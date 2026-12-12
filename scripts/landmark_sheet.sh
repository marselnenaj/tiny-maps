#!/bin/sh
# A contact sheet of landmark pictures (scripts/landmark_shots.mjs): each cropped to the map beside the side panel,
# four in a row (TILE=3x for three).   sh scripts/landmark_sheet.sh <out.jpg> <picture ...>
out="$1"; shift
montage "$@" -crop 500x560+255+30 +repage -tile ${TILE:-4x} -geometry 500x560+3+3 -background '#111' -quality 86 "$out"
