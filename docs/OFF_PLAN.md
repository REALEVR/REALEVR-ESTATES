# Off-plan projects

`/off-plan` lists homes sold before they are finished, by city, area, bedrooms and handover year. Each project page has a 3D explorer: building, level, home, rooms.

- **Projects** live in `shared/off-plan/kampala.ts` and `nairobi.ts`. Copy facts from a named source and leave out anything it does not say. Update `OFF_PLAN_CHECKED` in `index.ts` only after re-reading every source.
- **The model is illustrative.** `layout.ts` works it out from storeys, towers, homes and bedrooms, with standard room sizes. The page says so. Do not remove that label until the developer's real drawings are used.
- **Do not add** developers' renders or photos without their permission.
- **Tests:** `npm run test:off-plan`.
