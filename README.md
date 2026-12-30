# Inventory and point of sale

A full shop system: products and stock, a sales counter, invoices, purchases, accounts, staff, reports, team apps, a public website with an online shop, and settings for all of it. It runs as a static site on top of [Supabase](https://supabase.com), which holds the database, sign-in and files.

## Try it first, without Supabase

Until a Supabase project is connected, the site opens as a **test shop**: the whole site and its real database code run inside your browser, filled with made-up products, sales and staff up to today. Press a person on the sign-in page, or use these:

| Role | Email | Password |
| --- | --- | --- |
| Super admin | superadmin@example.com | demo1234 |
| Admin | admin@example.com | demo1234 |
| Manager | manager@example.com | demo1234 |
| Cashier | cashier@example.com | demo1234 |
| Store keeper | stock@example.com | demo1234 |
| Accountant | accounts@example.com | demo1234 |
| HR | hr@example.com | demo1234 |
| Delivery staff | delivery@example.com | demo1234 |

The bar on top lets you work as someone else or start again with fresh data. Everything you change stays in that one browser: other people and devices do not see it, no mail goes out and Google sign-in is off. The test shop disappears by itself once Supabase is connected, and none of these sign-ins exist there.

## Set it up

1. **Make a Supabase project.** Pick a region near you and keep the database password somewhere safe.
2. **Create the database.** In the project, open the SQL Editor, paste all of [`supabase/setup.sql`](supabase/setup.sql) and run it once, on an empty project.
3. **Tell Supabase your site's address.** Under Authentication, URL Configuration, set the Site URL to where the site will live (use `http://localhost:5173` while you try it on your computer).
4. **Connect the site.** Copy `.env.example` to `.env` and fill in the Project URL and the publishable key from the project's API settings. Never use the secret key here.
5. **Start it.**

   ```bash
   npm install
   npm run dev
   ```

6. **Create your account on the site right away.** Whoever signs up first becomes the super admin, so do this before you share the address. Everyone after that waits until an admin approves them and gives them a role.
7. **Optional: sample data.** To look around with made-up products and sales, run [`supabase/sample-data.sql`](supabase/sample-data.sql) in the SQL Editor after step 6. Do this on a trial project, because the made-up records are not easy to take out again.

Installed earlier? In the SQL Editor, run the files from [`supabase/migrations/`](supabase/migrations) that are newer than your installation, once each and in order. [`010_menus.sql`](supabase/migrations/010_menus.sql) adds the super admin: the admin account that was made first becomes it. [`011_twelve_more.sql`](supabase/migrations/011_twelve_more.sql) adds the cash drawer, GST, the credit book, sales without internet, batches, stock counts, combo packs and group prices. [`012_fixes.sql`](supabase/migrations/012_fixes.sql) lets the counter load more than 1,000 products, adds the backup that can be put back, and makes the dashboard and reports faster; the site needs it. [`013_correct_sale.sql`](supabase/migrations/013_correct_sale.sql) lets a saved bill be corrected. [`014_gstr1.sql`](supabase/migrations/014_gstr1.sql) adds the GSTR-1 file. [`015_quick_product.sql`](supabase/migrations/015_quick_product.sql) adds a missing product from the bill.

Then open Settings and fill in the shop's name, address, tax number and logo.

## Who sees which menu

The **super admin** sees everything and decides what the others see, admins included. Under Users and settings, Menu access:

- **By role:** tick the menus that everyone with a role gets. A menu with a lock needs more access than the role has; tick it and the role gets that access too, after you confirm.
- **By person:** add or take away menus for one person, on top of their role.

A menu that is switched off is gone from the menu, the search and the shortcuts, and its page does not open. What a role may read and change in the database is set apart from that, under Roles and permissions, so take the permission away as well when someone must not reach the data at all. Give a second person the Super admin role on the Users page if you want a stand-in; the last one cannot be removed.

## Selling without internet

Open the sales screen once with internet, on each device that sells. After that the site opens and sells there without internet too, to walk-in customers who pay in full. Each sale is kept on that device and sent by itself when the connection is back. A sale that no longer fits, for example because the last piece was sold elsewhere, waits under Sales, Made without internet, until a manager decides. Everything else, such as invoices, purchases and reports, needs the connection. Do not clear the browser's data while sales are waiting to be sent.

## GST

Put your GSTIN under Settings, Company, and HSN codes on your products. Bills then say "Tax invoice" and show CGST and SGST, or IGST when the customer's State is another one. Reports, Finance reports, GST report adds up a month by rate, by HSN code and by business customer. It is a help for your accountant and does not file a return.

GSTR-1 file, next to it, makes the JSON file that the GST portal takes under GSTR-1, Prepare Offline, for one month or three. It is laid out like the file of the portal's own offline tool 3.2.4 and holds tables 4, 5, 7, 8, 9B, 12 and 13. Before you download it, the page names what the portal would refuse, like a GSTIN with a typing mistake, and what you have to look at, like products without an HSN code or an older bill that was corrected since. Advances, exports, debit notes and amendments are not in it. Give each of your own units its GST name under Products, Units.

## Lists on a phone

Each row of a list is one short entry: its name, its figure, one line of facts and its status. The arrow at the end opens the rest and the buttons. Filters, sorting, export, print and choosing several rows are behind the button beside the search box. A table decides by itself what comes first; `phone` on a column in the code changes that.

## A product that is missing

Search or scan at the counter, on a new invoice, a quotation, a correction or an order to a supplier. When it is not there, "Add ... as a new product" opens a short form, and the product goes straight on the bill. Whoever may change products can use it. For others, like cashiers, tick "Add a missing product while making a bill" under Roles and permissions. Products added this way without a cost, or by somebody who may not change products, wait under Products, To check, and the bell says so.

## Put it online

`npm run build` makes a `dist` folder that any static host can serve.

- **GitHub Pages, from the main branch:** nothing to build. Pages opens the ready copy in `site/`. Put the Project URL and the publishable key into [`public/config.js`](public/config.js) and commit; the page itself shows each step until that is done. After changing code, run `npm run build:site` and commit `site/` too.
- **GitHub Pages, from Actions:** set Settings, Pages, Source to "GitHub Actions". Under Settings, Secrets and variables, Actions, Variables, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY`. Then run the "Put online" workflow from the Actions tab.
- **Vercel, Netlify or Cloudflare Pages:** build command `npm run build`, output folder `dist`, and the same two variables.

Afterwards, put the live address in Supabase as the Site URL (step 3). Calls and the camera scanner need an `https` address.

## Bills as a PDF

On a sale, **PDF** saves the bill as a file and **Send** sends it along. A phone hands the file to WhatsApp or any other app. A computer cannot do that from a website, so the file is saved and the chat opens, ready to attach it. The PDF is made on the device in the design chosen in Settings, Invoices. Its letters come from Inter (`src/assets`, made by `scripts/bill-fonts.py`); names in other scripts, such as Hindi or Gujarati, are drawn by the browser.

## Backups

Settings, Storage and backup saves the whole shop as one file. The super admin can put such a file back there, also into a new, empty project: sign up first, then choose the file. Everything in the shop is replaced, or nothing if something goes wrong. People keep the sign-in they have; someone who has none in the new project gets the old role back when signing up with the same email. Pictures, uploaded files, passwords and people's own chats, mails, notes and to-do lists are not in the file.

## What needs an account elsewhere

| Feature | What it uses |
| --- | --- |
| Sign-up and password mails | Supabase sends a few an hour for trials. Add your own SMTP under Authentication for real use. |
| Sign in with Google | Switch on the Google provider in Supabase, then the switch in Settings, Sign-in and access. |
| Messages to customers | Open ready-written in your own WhatsApp, mail or phone app. You press send there. |
| UPI payments | Go straight to your UPI ID. The site cannot see the money arrive, so check before you accept an order. |
| Card payments online | Not included. They need a payment company and its approval. |
| Calls | Go from browser to browser. Some strict office networks block that; a TURN server would be needed there. |

## How it is made

- `src/`: React, TypeScript and Tailwind. `src/App.tsx` lists every page, `src/pages/defs.tsx` describes the simple lists and forms.
- `supabase/migrations/`: tables, rules and functions. Sales, purchases, returns, payments and transfers only happen inside database functions, so stock, dues and the double-entry books always change together. Row level security guards every table.
- `src/lib/words.ts`: menus, buttons and labels in Hindi, Arabic, Spanish, French and German. Anything not listed shows in English.
- After you change a migration, run `bash scripts/build-setup.sh` to refresh `setup.sql`.

## Tests

```bash
npm run test:db   # rules, stock and money, on a plain Postgres
npm test          # opens every page and does the main jobs
```

Both need a local Postgres (`PGHOST`, `PGUSER`, `PGPASSWORD`). On every push, GitHub also starts a real Supabase, uses the site in a browser and saves pictures of every page.
