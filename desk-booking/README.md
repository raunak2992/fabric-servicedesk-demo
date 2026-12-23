# Lantern House: desk and room booking as a Fabric App

A 3D office you can fly through. Pick a floor from the outside, fly in, pick a coloured desk or room, sit down to see its view, and book it. Bookings are written to the app's own SQL database in Fabric.

The company, the building, the people and every booking are invented.

## Try it without Fabric

```bash
npx -y npm@11 install
npx -y npm@11 run preview:build
```

Open `packages/frontend/dist-preview/preview.html`. It uses mock data held in the page, and says so on screen.

## How it is built

| Part | Where |
| --- | --- |
| Floor plan, booking rules, mock data | `packages/shared/src` |
| Database tables and access rules | `packages/data/src` (`Booking`, `Space`) |
| 3D scene (Three.js, no image or model files) | `packages/frontend/src/scene` |
| Screens | `packages/frontend/src/booking` |
| Reads and writes to Fabric | `packages/frontend/src/services/booking/rayfin.ts` |
| Mock data as CSV: 40 past and 10 coming working days | `mock-data/`, rebuilt with `npm run mock-data` |

If the browser has no WebGL, the floor buttons and "Show as a list" still let people book.

## Design choices that matter in real use

- **Double booking is stopped by the database.** `Booking.slotKey` (space, day and hour) is unique. Two people can press Book in the same second; one gets the desk and the other is told who took it.
- **One desk per person per day** uses a second unique column, `holderKey`. SQL Server allows only one NULL in a unique column, so room rows carry a harmless unique value there.
- **A meeting is one row per hour.** The data API has no multi-row transaction, so if a later hour fails the app deletes the hours it had already saved. If the browser closes at that exact moment, the earlier hours stay booked.
- **The day is stored as text** (`2026-12-24`). A datetime would move to the previous day for some time zones.
- **Bookings refresh every 30 seconds**, so a desk can look free for that long after someone takes it.

## Limits

- Everyone who can open the app can see who sits where. Think about that before using real names.
- The database checks that you only create and delete your own rows. It does not check that `slotKey` matches the space and hour, so a person writing directly to the API could store a wrong key. A server function would close that gap.
- There is no check-in, so no-shows keep their desk.
- The app calls the signed-in person by the first part of their email address, because the session gives no display name.

See [DEPLOY.md](DEPLOY.md) to put it in a workspace.
