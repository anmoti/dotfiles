/*
 * rpcs - PJL + RPCS stream writer for the CASIO SPEEDIA V2500 (A4, 600 dpi, colour)
 *
 * Independent of CUPS and PAPPL: the caller feeds raster lines and receives bytes through a
 * write callback.  Stream layout and values come from static analysis of the Windows driver
 * and were confirmed on the printer (see the speedia-v2500 journals).
 */
#ifndef RPCS_H
#define RPCS_H

#include <stddef.h>

typedef struct rpcs_s rpcs_t;

/* Receives the stream.  Return 0 on success, -1 on error. */
typedef int (*rpcs_write_cb_t)(void *data, const void *buf, size_t len);

/*
 * maximum: 0 = "standard" printable area (4720x6774, edge offset 120 dots),
 *          1 = "maximum" area (4960x7015, offset 0)   (cfz/metadata/paper/maximum.json)
 * shift_x/shift_y: image position adjustment in dots, added to PAGEORIGINX/Y
 */
rpcs_t *rpcs_new(rpcs_write_cb_t cb, void *data, int maximum, int shift_x, int shift_y);
void    rpcs_free(rpcs_t *r);

int rpcs_job_start(rpcs_t *r, const char *title);
int rpcs_page_start(rpcs_t *r);
/* y counts from the top of the full sheet (A4 600 dpi: 4960 x 7016); lines must arrive in order.
 * ncolors: 1 = sGray, 3 = sRGB (8 bits each, chunky). */
int rpcs_line(rpcs_t *r, unsigned y, const unsigned char *line, unsigned width, int ncolors);
int rpcs_page_end(rpcs_t *r);
int rpcs_job_end(rpcs_t *r);

#endif
