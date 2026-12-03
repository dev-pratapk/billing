# 0023 App structure: navigation, section tabs, shared screen parts

Status: Accepted

## Context
A review of every screen (desktop and 390 px phone) found things in odd places: Stock, Purchases,
Day end, Returns and Missing numbers were only reachable from buttons on other screens; Settings was one
long page; the phone top bar had Account, Settings and Log out side by side (a slip logs out and loses
the bill); date boxes showed mm/dd/yyyy; confirmations used the browser's own box; every screen drew its
own buttons and back links, so they looked slightly different. The app is the base for the AI agents
layer that comes next, so it has to be tidy first.

## Decision
- **Navigation.** Sidebar in groups: Sell (New Bill, Bills, Customers), Stock (Products, Stock), Shop
  (Dashboard, Settings). Name, My account and Log out sit in an account menu at the bottom of the
  sidebar and at the top right on phones. Phone bottom bar: New Bill, Bills, Products, Dashboard (owner)
  or Customers (staff), More. More opens a sheet with the rest.
- **Section tabs** (links, so Back and reload keep the place): Bills · Returns · Day end · Missing
  numbers; Stock · Purchases · Stock count; Settings split into Shop & logo, Print & WhatsApp, Staff
  logins, Offline billing, Returns, Categories, Export & backup (`/settings?tab=…`).
- **Shared parts:** `PageHeader` (back link, title, actions), `SectionNav`, `useConfirm()` (in-app
  "Are you sure?" box, falls back to the browser box outside the app layout), `DateField` (shows
  "03 Dec 2026", sends YYYY-MM-DD), `FilterSheet` (filters in a bottom sheet on phones, inline on wide
  screens), `NativeSelect` (one look for every select), button sizes `xl` / `icon-xl` (48 px).
- Owner-only paths now also cover Day end, Purchases and Stock count, so staff do not see them in menus.
- Bill screen actions: WhatsApp first, then Print 80 mm, Print A4, Download; the bill link is a Copy /
  Open row instead of a long address; Cancel is a quiet red button with its own confirm.

## Rejected
- shadcn `Sidebar` component: heavy for six links, and the phone already has a bottom bar.
- Custom (non-native) selects: the phone's own picker is easier for staff and works with forms.

## Consequences
- e2e tests use `confirmBox`, `logOut` and `openNav` helpers instead of browser dialogs.
- New screens should use `PageHeader`, `buttonVariants({ size: "xl" })` for link buttons, and
  `useConfirm()` for confirmations.
