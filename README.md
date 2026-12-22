# Tenant World

**Your company, drawn as a living 3D city.** Tenant World reads a Workday tenant and turns it into a place you can fly around: towers are organisations, people walk the streets, and lorries carry invoices.

![A 3D city with company towers, a river, roads and factories, and a panel of totals on each side](docs/city.png)

Try it without a Workday account. It opens on a made-up company called Larkmoor Group.

```bash
git clone https://github.com/mzthzw/tenant-world.git
cd tenant-world
npm install
npm run build
npm start          # http://127.0.0.1:4173
```

Needs Node 22.

## What you're looking at

| In the city | In Workday |
|---|---|
| Towers and offices | Companies, cost centres and teams; taller means more people |
| People walking | Workers |
| Delivery vehicles | Supplier invoices |
| Couriers | Tasks and approvals waiting for someone |
| Factories with beacons | Integrations, coloured by their last run |
| Trams on the outer line | Scheduled processes |

Click anything to see the record behind it. Press `T` for a guided tour, `L` to hide labels, or `1` to `6` to jump between layers.

| Invoice traffic | Integration works |
|---|---|
| ![Close view of the city streets beside a list of invoices that need attention](docs/finance.png) | ![A district of factories, each one an integration, beside a list showing which completed or failed](docs/integrations.png) |

## Connect your own tenant

Copy `.env.example` to `.env`, fill in your Workday API client details and restart. The server only reads, listens on your own computer, and keeps the credentials out of the browser.

The API client needs read access to workers, organisations, supplier invoices, business process transactions, integrations and schedules.

## Built with

[Three.js](https://threejs.org) and Vite, with a small Node server and no framework. The buildings, people and vehicles are generated in code (`src/assets.js`), so there are no 3D model files.

An independent project, not affiliated with or endorsed by Workday.
