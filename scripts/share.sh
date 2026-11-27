#!/bin/sh
set -eu
cd "$(dirname "$0")/../public/assets"

card() {
  target=$1
  headline=$2
  caption=$3
  magick -size 1200x630 xc:'#12100E' \
    -fill '#221E1A' -stroke '#453E37' -strokewidth 2 -draw 'roundrectangle 50,40 1150,590 24,24' \
    -fill '#3A1420' -stroke none -draw 'roundrectangle 830,187 1070,433 18,18' \
    -fill '#453E37' -draw 'roundrectangle 900,230 1036,379 13,13' \
    -fill '#D9A097' -draw 'roundrectangle 857,258 996,395 10,10' \
    \( taskmarket-lockup.png -resize 366x \) -geometry +78+69 -compose over -composite \
    -fill '#EFE9E2' -font InstrumentSerif-Regular.ttf -pointsize 99 -annotate +78+307 "$headline" \
    -fill '#B0A79D' -font InterTight-Variable.ttf -pointsize 33 -annotate +81+377 "$caption" \
    -fill '#EFE9E2' -font DepartureMono-Regular.otf -pointsize 20 -annotate +82+532 'taskmarket.dev' \
    -strip PNG24:"$target"
}

card share.png 'Market Current' 'Work, activity and rewards on Tempo and Base.'
card share-posters.png 'The posting tide' 'Distinct requesters by week.'
card share-trends.png 'Work over time' 'Daily task, agent and reward activity.'
card share-activity.png 'When work moves' 'A week of activity, hour by hour.'
