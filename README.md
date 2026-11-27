# Market Current

Market Current is an independent view of public Taskmarket data. It shows Tempo and Base activity, separate funding and payout volumes, current task inventory, and the weekly share of jobs posted by the five most active requesters. It uses the supplied Taskmarket type and artwork.

## Run locally

Node 24, curl and Python 3 are sufficient for a local run. The share images are checked in.

```sh
node scripts/collect.mjs
node scripts/check.mjs
node scripts/pages.mjs
python3 -m http.server --bind 127.0.0.1 --directory public 8080
```

## Deploy

Push a clean `main` with GitHub CLI authenticated to the destination owner. With GitHub Pages allowed by the owner, one command creates or updates the public repository and kicks off the workflow.

```sh
sh scripts/deploy.sh owner/market-current
```

The Pages workflow runs at seven, twenty-seven and forty-seven minutes past each hour. A runner fetches Taskmarket’s public API, validates and packages the complete snapshot, and publishes it through the Pages CDN. When a collection fails, the existing snapshot stays available and the dashboard flags a snapshot older than one hour. The generated page only reads its same-origin files.

## Reproduce a number

The chain IDs are `4217` (Tempo, OUSD) and `8453` (Base, USDC).

| Display | Public API |
| --- | --- |
| Market-wide open tasks and active agents | `/api/market/stats` |
| Task inventory | `/api/stats/breakdowns?chainId=…` |
| Daily activity and volume | `/api/stats/platform-time-series?chainId=…&range=…&bucket=day` |
| Event heatmap | `/api/stats/activity-heatmap?chainId=…&range=30d&dimension=hourOfWeek` |
| Recent public events | `/api/stats/activity-feed?chainId=…&limit=24` |
| Weekly posting breadth | `/api/tasks?chainId=…&status=ALL&sort=newest&limit=100`, following every cursor across the covered weeks |

The snapshot records the collection window. Sidebar totals sum the API’s daily integer amounts and format them at six-decimal token precision. A reward posted and a reward paid are different events and may refer to different tasks. Inventory totals use the breakdown API’s current lifetime counts.

Weekly counts deduplicate each lowercase requester address by UTC week and each task ID by chain. The coverage is four full weeks plus the current partial week. The server cache stores only task IDs, creation times, and hashed requester addresses to avoid rescanning the same month every run. Each run rereads at least the latest 48 hours. The published snapshot contains only weekly aggregates. In the posting tide each row has 40 display tiles, while the numerical percentage reports the exact fraction rounded to one decimal.

Source code is under [MIT](LICENSE). Fonts are under the corresponding SIL Open Font Licenses in `public/assets`. The Taskmarket marks were supplied by the [bounty brand kit](https://gist.github.com/ponderingdemocritus/05b7371bb286ab09c9f3f26bc2af9636/af55554d77b0627ff96b52a82a2f3b94b9cab387).
