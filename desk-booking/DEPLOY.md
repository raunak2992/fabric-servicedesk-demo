# Deploy to Fabric

Commands follow the Rayfin 2.1 docs installed in `node_modules/@microsoft/rayfin-guide/assets/docs`.

You need Node 22.13 or later, a workspace on Fabric capacity where you are contributor or admin, and the Fabric Apps tenant setting turned on.

```bash
npx -y npm@11 install
npx rayfin login
npx rayfin up --dry-run --workspace <workspace>
npx rayfin up --workspace <workspace>
```

Read the dry run first and check the workspace name. The app item is called `lantern-desk-booking`; it brings its own SQL database and does not touch other apps.

## Fill it with mock data

Open the app, then **My bookings**, **Mock data**, **Load mock data**. It writes about 370 spaces and 2,300 bookings through the data API, about five a second, so it takes about ten minutes. Faster loads were cut off by Fabric after about 950 rows, and the app could not read for some minutes. If it stops, run it again: rows that exist are skipped. **Remove mock data** deletes only the mock rows you loaded.

## Check after the first deploy

1. Book a desk, reload the page, and see that it is still yours.
2. Book a second desk on the same day. The app should offer to switch.
3. In two browser windows, open the same free desk and book it in both. The second must be refused by name. This proves the unique columns reached the database.
4. Book two hours in a room, then cancel. Both hours should be free again.
5. Take a space out of service in the SQL database, then reload: `UPDATE dbo.Spaces SET isActive = 0 WHERE code = 'L3-S04'`. Check the table name in the portal first.

## Share it

Give people **Run and interact** on the app item. A Fabric capacity must be running for the app to work. A trial capacity ends with the trial.
