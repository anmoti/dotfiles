/* rpcs - PJL + RPCS stream writer for the CASIO SPEEDIA V2500.  See rpcs.h. */
#include "rpcs.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Printable area for A4 at 600 dpi (cfz/metadata/paper/{standard,maximum}.json):
 *   standard: 4720 x 6774, edge offset 120      maximum: 4960 x 7015, edge offset 0 */
#define PWMAX 4960
#define BAND_H 1024
#define STRIDE (((PWMAX * 24 + 31) >> 5) * 4)

#define UEL "\033%-12345X"   /* holds a '%': never use it as a printf format */

struct rpcs_s {
  rpcs_write_cb_t cb;
  void *data;
  int pw, ph, off;          /* printable area and its offset from the paper edge (dots) */
  int shift_x, shift_y;     /* image position adjustment (dots) */
  char name[41];
  unsigned char *band;      /* BAND_H rows of pw BGR pixels */
  unsigned char *body;      /* RLE output of one image */
  unsigned char *planes;    /* one row as B,G,R planes */
  int next;                 /* next band to emit */
  int in_band;              /* rows held in `band` */
  int err;
};

#define NBANDS(r) (((r)->ph + BAND_H - 1) / BAND_H)

static int out(rpcs_t *r, const void *buf, size_t len)
{
  if (!r->err && r->cb(r->data, buf, len) < 0) r->err = 1;
  return r->err ? -1 : 0;
}

static int out_str(rpcs_t *r, const char *s) { return out(r, s, strlen(s)); }

static void put32(unsigned char *o, uint32_t v)
{
  o[0] = v >> 24; o[1] = v >> 16; o[2] = v >> 8; o[3] = v;
}

static void out32(rpcs_t *r, uint32_t v)
{
  unsigned char b[4];
  put32(b, v);
  out(r, b, 4);
}

/* ---- line RLE (rle_line_encode of the driver) ------------------------------------------- */

static unsigned char *rle_ext(unsigned char *o, unsigned v)
{
  unsigned k = v / 255;
  while (k--) *o++ = 0xff;
  *o++ = v % 255;
  return o;
}

static unsigned char *rle_token(unsigned char *o, unsigned z, int flag, unsigned n,
                                const unsigned char *d, unsigned dl)
{
  unsigned char *h = o++;
  *h = flag;
  if (z < 15) *h |= z << 3; else { *h |= 0x78; o = rle_ext(o, z - 15); }
  if (n - 1 < 7) *h |= n - 1; else { *h |= 7; o = rle_ext(o, n - 8); }
  memcpy(o, d, dl);
  return o + dl;
}

/* out must hold 2*len+16 bytes; trailing zeros are not emitted */
static size_t rle_encode(const unsigned char *line, size_t len, unsigned char *outp)
{
  unsigned char *o = outp;
  size_t i = 0;
  while (i < len) {
    unsigned z = 0;
    while (i < len && line[i] == 0) { z++; i++; }
    if (i >= len) break;
    unsigned char b = line[i];
    size_t run = 0;
    while (i + 1 + run < len && line[i + 1 + run] == b) run++;
    if (run >= 2) {
      o = rle_token(o, z, 0x80, run, &b, 1);
      i += run + 1;
    } else {
      size_t j = i;
      while (j < len && line[j] != 0) {
        if (j + 2 < len && line[j] == line[j + 1] && line[j] == line[j + 2] && j > i) break;
        j++;
      }
      o = rle_token(o, z, 0, j - i, line + i, j - i);
      i = j;
    }
  }
  return o - outp;
}

/* ---- image object (tag 0x51, 32-bit coordinates, BGR pixels) ----------------------------- */

static void emit_image(rpcs_t *r, const unsigned char *bgr, int w, int h, int x, int y)
{
  size_t raw = (size_t)w * 3 * h, blen = 0;
  size_t stride = ((w * 24 + 31) >> 5) * 4;
  for (int row = 0; row < h; row++) {
    const unsigned char *p = bgr + (size_t)row * w * 3;
    memset(r->planes, 0, stride);
    for (int i = 0; i < w; i++) {
      r->planes[i] = p[i * 3];
      r->planes[w + i] = p[i * 3 + 1];
      r->planes[2 * w + i] = p[i * 3 + 2];
    }
    size_t n = rle_encode(r->planes, stride, r->body + blen + 4);
    put32(r->body + blen, n);
    blen += 4 + n;
  }
  int comp = blen < raw;
  unsigned char hdr[3] = {0x51, comp ? 0x2f : 0x07, 0x01};
  out(r, hdr, 3);
  out32(r, w); out32(r, h); out32(r, x); out32(r, y);
  out32(r, w); out32(r, h);
  if (comp) {
    out32(r, blen);
    out(r, r->body, blen);
  } else {
    out32(r, raw);
    out(r, bgr, raw);
  }
}

static void emit_band(rpcs_t *r, int k, int rows)
{
  int first = -1, last = -1;
  for (int row = 0; row < rows; row++) {
    const unsigned char *p = r->band + (size_t)row * r->pw * 3;
    int blank = 1;
    for (size_t i = 0; i < (size_t)r->pw * 3; i++)
      if (p[i] != 0xff) { blank = 0; break; }
    if (!blank) { if (first < 0) first = row; last = row; }
  }
  unsigned char t[5] = {0x24};
  put32(t + 1, k);
  out(r, t, 5);
  /* The driver splits an image whose w*h*4+0x100 exceeds the printer memory value it declares in
   * PrnPageStart (1000 << 10); rows per piece = (mem - 0x100) / w / 4  (FUN_60927100). */
  const int max_rows = (1000 * 1024 - 0x100) / (r->pw * 4);
  for (int row = first; first >= 0 && row <= last; row += max_rows) {
    int n = last - row + 1 < max_rows ? last - row + 1 : max_rows;
    emit_image(r, r->band + (size_t)row * r->pw * 3, r->pw, n, 0, k * BAND_H + row);
  }
  t[0] = 0x25;
  out(r, t, 5);
}

/* ---- job / page ------------------------------------------------------------------------- */

rpcs_t *rpcs_new(rpcs_write_cb_t cb, void *data, int maximum, int shift_x, int shift_y)
{
  rpcs_t *r = calloc(1, sizeof *r);
  if (!r) return NULL;
  r->cb = cb;
  r->data = data;
  r->pw = maximum ? 4960 : 4720;
  r->ph = maximum ? 7015 : 6774;
  r->off = maximum ? 0 : 120;
  r->shift_x = shift_x;
  r->shift_y = shift_y;
  r->band = malloc((size_t)BAND_H * PWMAX * 3);
  r->body = malloc((size_t)BAND_H * (STRIDE * 2 + 16));
  r->planes = malloc(STRIDE);
  if (!r->band || !r->body || !r->planes) { rpcs_free(r); return NULL; }
  return r;
}

void rpcs_free(rpcs_t *r)
{
  if (!r) return;
  free(r->band); free(r->body); free(r->planes);
  free(r);
}

int rpcs_job_start(rpcs_t *r, const char *title)
{
  size_t n = 0;
  for (; title && *title && n < 40; title++)
    r->name[n++] = (*title >= 0x20 && *title < 0x7f && *title != '"') ? *title : '_';
  r->name[n] = 0;

  char buf[256];
  out_str(r, UEL);
  snprintf(buf, sizeof buf,
           "@PJL JOB NAME = \"%s\"\r\n@PJL SET COPIES = 1\r\n@PJL SET DUPLEX = OFF\r\n"
           "@PJL SET DATAMODE = COLOR\r\n@PJL ENTER LANGUAGE = RPCS\n", r->name);
  out_str(r, buf);
  out_str(r, "\xf0RPCS driver product version 1.3.0.1\xff");
  static const unsigned char js[] = {0x20, 0, 2, 0, 1, 0, 0, 0, 1, 0x34};
  return out(r, js, sizeof js);
}

int rpcs_page_start(rpcs_t *r)
{
  char buf[320];
  out_str(r, UEL);
  /* Coordinate 0 is the paper edge unless PAGEORIGINX/Y move it: the standard printable area
   * starts `off` dots inside the paper (cfz/metadata/paper/standard.json offsetx/offsety). */
  snprintf(buf, sizeof buf,
           "@PJL SET APLPAGELAYOUT = PORTRAIT\r\n@PJL SET PAPER = A4\r\n@PJL SET APLPAGESIZE = A4\r\n"
           "@PJL SET RESOLUTION = 600\r\n@PJL SET BITSPERDOT = 2\r\n@PJL SET PAGEORIGINX = %d\r\n"
           "@PJL SET PAGEORIGINY = %d\r\n@PJL SET ROTATE = OFF\r\n@PJL ENTER LANGUAGE = RPCS\n",
           r->off + r->shift_x, r->off + r->shift_y);
  out_str(r, buf);

  static const unsigned char opt[] = {0x70, 0x0f, 0x67, 0x00, 0x64, 0x04, 0x77, 0x01, 0x62, 0x55};
  unsigned char ps[1 + 4 + 4 + 3 + 4 + 8 + 2];
  ps[0] = 0x22;
  put32(ps + 1, r->pw); put32(ps + 5, r->ph);
  ps[9] = 0x81; ps[10] = 60; ps[11] = 60;          /* colour page, 2 bits/dot, 600 dpi */
  put32(ps + 12, BAND_H);
  ps[16] = 1000 >> 8; ps[17] = 1000 & 255; ps[18] = 400 >> 8; ps[19] = 400 & 255;
  ps[20] = 500 >> 8;  ps[21] = 500 & 255;  ps[22] = 0;        ps[23] = 16;
  ps[24] = 0; ps[25] = sizeof opt;
  out(r, ps, sizeof ps);
  out(r, opt, sizeof opt);
  static const unsigned char band_hdr[] = {0x41, 0x02};
  r->next = 0;
  r->in_band = 0;
  return out(r, band_hdr, 2);
}

int rpcs_line(rpcs_t *r, unsigned y, const unsigned char *line, unsigned width, int ncolors)
{
  if ((int)y < r->off || (int)y - r->off >= r->ph) return 0;
  int dy = (int)y - r->off, br = dy % BAND_H;
  unsigned char *o = r->band + (size_t)br * r->pw * 3;
  for (int i = 0; i < r->pw; i++) {
    unsigned c = r->off + i;
    if (c >= width) { o[0] = o[1] = o[2] = 0xff; }
    else if (ncolors == 1) { o[0] = o[1] = o[2] = line[c]; }
    else { o[0] = line[c * 3 + 2]; o[1] = line[c * 3 + 1]; o[2] = line[c * 3]; }
    o += 3;
  }
  r->in_band = br + 1;
  if (br == BAND_H - 1 || dy == r->ph - 1) {
    emit_band(r, r->next++, r->in_band);
    r->in_band = 0;
  }
  return r->err ? -1 : 0;
}

int rpcs_page_end(rpcs_t *r)
{
  /* page shorter than the printable area: flush the partial band, then empty bands */
  if (r->in_band > 0 && r->next < NBANDS(r)) emit_band(r, r->next++, r->in_band);
  r->in_band = 0;
  while (r->next < NBANDS(r)) emit_band(r, r->next++, 0);
  static const unsigned char end = 0x23;
  return out(r, &end, 1);
}

int rpcs_job_end(rpcs_t *r)
{
  char buf[96];
  out_str(r, UEL);
  snprintf(buf, sizeof buf, "@PJL EOJ NAME = \"%s\"\r\n", r->name);
  return out_str(r, buf);
}
