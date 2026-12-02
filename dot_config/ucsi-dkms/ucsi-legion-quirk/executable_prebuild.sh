#!/bin/sh
# DKMS PRE_BUILD: fetch the upstream ucsi_acpi.c/ucsi.h matching the target
# kernel and apply the Legion quirk. Any failure aborts the build so that the
# stock module stays in use.

set -eu

# Drop the release suffix from the kernel version.
kver="${1%%-*}"

# Upstream tags omit a trailing .0.
case "$kver" in *.0) kver="${kver%.0}" ;; esac

base="https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/plain/drivers/usb/typec/ucsi"
for f in ucsi_acpi.c ucsi.h; do
    curl -fsS --max-time 60 -o "$f" "$base/$f?h=v$kver"
done

# Older kernels lack ucsi_acpi_read_version(), so the quirk cannot be built.
# Fail early with a clear message instead of applying a fuzzy patch.
grep -q 'ucsi_acpi_read_version' ucsi_acpi.c || {
    echo "ucsi-dkms: kernel $kver is too old (needs >= 6.11)" >&2
    exit 1
}

patch --forward ucsi_acpi.c ucsi-legion-quirk.patch

# Sanity-check that the quirk is actually in the source.
grep -q ucsi_legion_ops ucsi_acpi.c
