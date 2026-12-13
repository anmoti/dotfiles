/*
 * speedia-v2500-app - PAPPL printer application for the CASIO SPEEDIA V2500 (RPCS only)
 *
 * Accepts PWG raster / JPEG / PNG (PAPPL's own filters), converts the raster to PJL + RPCS
 * with rpcs.c and sends it to the printer, e.g. socket://<ip>:9100.
 *
 * Mapping to PAPPL concepts:
 *   media margins 0 (borderless)   -> "maximum" printable area (4960x7015)
 *   media margins 5.08 mm          -> "standard" printable area (4720x6774, 120 dots in)
 *   media-left/top-offset          -> driver's "image position adjustment" (PAGEORIGINX/Y)
 * Limits: A4 portrait, 600 dpi, colour/gray, one-sided.
 */
#include <pappl/pappl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "rpcs.h"

#ifndef MARGIN
#define MARGIN 0                 /* hundredths of mm; 0 = maximum area, 508 = standard area */
#endif
#define DOTS_PER_100MM_NUM 600   /* dots = hundredths of mm * 600 / 2540 */
#define DOTS_PER_100MM_DEN 2540

typedef struct
{
  rpcs_t          *r;
  pappl_device_t  *device;
  unsigned char   *buf;       /* whole stream, sent in one go at the end of the job */
  size_t          len, cap;
} v2500_job_t;

static int dev_write(void *data, const void *buf, size_t len)
{
  v2500_job_t *j = data;
  if (j->len + len > j->cap) {
    size_t cap = j->cap ? j->cap : 1 << 20;
    while (cap < j->len + len) cap *= 2;
    unsigned char *p = realloc(j->buf, cap);
    if (!p) return -1;
    j->buf = p; j->cap = cap;
  }
  memcpy(j->buf + j->len, buf, len);
  j->len += len;
  return 0;
}

/* Send the collected stream in 16 KiB writes (what a plain socket client does) */
static bool send_all(v2500_job_t *j)
{
  for (size_t off = 0; off < j->len; ) {
    size_t n = j->len - off < 16384 ? j->len - off : 16384;
    if (papplDeviceWrite(j->device, j->buf + off, n) < 0) return false;
    off += n;
  }
  papplDeviceFlush(j->device);

  /* Closing before the printer's status reply is read made it reset the job (panel "P2:
   * memory error"); wait for "USTATUS JOB / END" like the CUPS socket backend waits. */
  char tail[256] = "";
  size_t tl = 0;
  time_t limit = time(NULL) + 60;            /* the Windows language monitor's EOJTimeout default */
  while (time(NULL) < limit) {
    char rb[128];
    ssize_t n = papplDeviceRead(j->device, rb, sizeof rb);
    if (n <= 0) continue;                      /* read timeout: keep waiting */
    if (tl + n >= sizeof tail) {               /* keep only the newest bytes */
      size_t drop = tl + n - (sizeof tail - 1);
      memmove(tail, tail + drop, tl - drop);
      tl -= drop;
    }
    memcpy(tail + tl, rb, n);
    tl += n;
    tail[tl] = 0;
    if (strstr(tail, "USTATUS JOB\r\nEND")) break;
  }
  return true;
}

static bool v2500_rstartjob(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device)
{
  v2500_job_t *j = calloc(1, sizeof *j);
  if (!j) return false;
  j->device = device;

  int maximum = options->media.left_margin == 0 && options->media.top_margin == 0;
  int sx = options->media.left_offset * DOTS_PER_100MM_NUM / DOTS_PER_100MM_DEN;
  int sy = options->media.top_offset * DOTS_PER_100MM_NUM / DOTS_PER_100MM_DEN;

  j->r = rpcs_new(dev_write, j, maximum, sx, sy);
  if (!j->r) { free(j); return false; }
  papplJobSetData(job, j);
  papplLogJob(job, PAPPL_LOGLEVEL_INFO, "RPCS: %s area, shift %d,%d dots",
              maximum ? "maximum" : "standard", sx, sy);
  return rpcs_job_start(j->r, papplJobGetName(job)) == 0;
}

static bool v2500_rstartpage(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device,
                             unsigned page)
{
  (void)options; (void)page;
  v2500_job_t *j = papplJobGetData(job);
  j->device = device;
  return rpcs_page_start(j->r) == 0;
}

static bool v2500_rwriteline(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device,
                             unsigned y, const unsigned char *line)
{
  v2500_job_t *j = papplJobGetData(job);
  j->device = device;
  if (papplJobIsCanceled(job)) return false;
  int ncolors = options->header.cupsBitsPerPixel == 8 ? 1 : 3;
  return rpcs_line(j->r, y, line, options->header.cupsWidth, ncolors) == 0;
}

static bool v2500_rendpage(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device,
                           unsigned page)
{
  (void)options; (void)page;
  v2500_job_t *j = papplJobGetData(job);
  j->device = device;
  return rpcs_page_end(j->r) == 0;
}

static bool v2500_rendjob(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device)
{
  (void)options;
  v2500_job_t *j = papplJobGetData(job);
  if (!j) return true;
  j->device = device;
  bool ok = rpcs_job_end(j->r) == 0 && send_all(j);
  rpcs_free(j->r);
  free(j->buf);
  free(j);
  papplJobSetData(job, NULL);
  return ok;
}

/* Raw (printer-ready RPCS) file: copy it to the device as it is. */
static bool v2500_printfile(pappl_job_t *job, pappl_pr_options_t *options, pappl_device_t *device)
{
  (void)options;
  FILE *fp = fopen(papplJobGetFilename(job), "rb");
  if (!fp) return false;
  char buf[65536];
  size_t n;
  bool ok = true;
  while (ok && (n = fread(buf, 1, sizeof buf, fp)) > 0)
    ok = papplDeviceWrite(device, buf, n) >= 0;
  fclose(fp);
  papplDeviceFlush(device);
  if (ok) papplJobSetImpressionsCompleted(job, 1);
  return ok;
}

static bool v2500_driver_cb(pappl_system_t *system, const char *driver_name, const char *device_uri,
                            const char *device_id, pappl_pr_driver_data_t *d, ipp_t **driver_attrs,
                            void *data)
{
  (void)system; (void)driver_name; (void)device_uri; (void)device_id; (void)driver_attrs; (void)data;

  d->printfile_cb  = v2500_printfile;
  d->rendjob_cb    = v2500_rendjob;
  d->rendpage_cb   = v2500_rendpage;
  d->rstartjob_cb  = v2500_rstartjob;
  d->rstartpage_cb = v2500_rstartpage;
  d->rwriteline_cb = v2500_rwriteline;

  d->format = "application/vnd.casio-rpcs";
  strncpy(d->make_and_model, "CASIO SPEEDIA V2500", sizeof d->make_and_model - 1);
  d->kind = PAPPL_KIND_DOCUMENT;
  d->ppm = d->ppm_color = 20;

  d->orient_default  = IPP_ORIENT_NONE;
  d->quality_default = IPP_QUALITY_NORMAL;

  d->num_resolution = 1;
  d->x_resolution[0] = d->y_resolution[0] = 600;
  d->x_default = d->y_default = 600;

  d->raster_types    = PAPPL_PWG_RASTER_TYPE_SRGB_8 | PAPPL_PWG_RASTER_TYPE_SGRAY_8;
  d->color_supported = PAPPL_COLOR_MODE_AUTO | PAPPL_COLOR_MODE_COLOR | PAPPL_COLOR_MODE_MONOCHROME;
  d->color_default   = PAPPL_COLOR_MODE_AUTO;

  d->sides_supported = PAPPL_SIDES_ONE_SIDED;
  d->sides_default   = PAPPL_SIDES_ONE_SIDED;

  /* A4 only.  Margin 0 selects the maximum printable area (edge to edge); the standard area
   * would be 120 dots = 5.08 mm in (margin 508). */
  d->borderless = true;
  d->left_right = MARGIN;
  d->bottom_top = MARGIN;
  d->num_media  = 1;
  d->media[0]   = "iso_a4_210x297mm";

  /* Image position adjustment (the driver's "adjustimgpos", up to 50 mm either way). */
  d->left_offset_supported[0] = d->top_offset_supported[0] = -5000;
  d->left_offset_supported[1] = d->top_offset_supported[1] = 5000;

  d->num_source = 1;
  d->source[0]  = "tray-1";
  d->num_type   = 1;
  d->type[0]    = "stationery";

  pappl_media_col_t *m = &d->media_ready[0];
  strncpy(m->size_name, "iso_a4_210x297mm", sizeof m->size_name - 1);
  m->size_width    = 21000;
  m->size_length   = 29700;
  m->left_margin   = m->right_margin = d->left_right;
  m->top_margin    = m->bottom_margin = d->bottom_top;
  strncpy(m->source, d->source[0], sizeof m->source - 1);
  strncpy(m->type, d->type[0], sizeof m->type - 1);
  d->media_default = d->media_ready[0];

  return true;
}

static const char *v2500_autoadd(const char *device_info, const char *device_uri,
                                 const char *device_id, void *data)
{
  (void)device_info; (void)device_uri; (void)device_id; (void)data;
  return NULL;                               /* add the printer by hand with a socket:// URI */
}

static pappl_pr_driver_t drivers[] = {
  {"casio_speedia_v2500", "CASIO SPEEDIA V2500 (RPCS)", NULL, NULL}
};

int main(int argc, char *argv[])
{
  return papplMainloop(argc, argv, "0.1", NULL,
                       (int)(sizeof drivers / sizeof drivers[0]), drivers,
                       v2500_autoadd, v2500_driver_cb,
                       NULL, NULL, NULL, NULL, NULL);
}
