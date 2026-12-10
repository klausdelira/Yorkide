# Mete Yorkide sou entènèt ak Supabase — youn apre lot

Fè etap yo nan lòd. Pa pase nan pwochen an si youn pa fini.

## A. Supabase (baz done a)
1. Ale sou **supabase.com** → kreye yon kont → **New project**. Mete yon non, yon modpas pou baz done a (kenbe l byen), chwazi rejyon ki pi pre w. Tann 1–2 minit pou pwojè a pare.
2. Nan meni agòch, ouvri **SQL Editor**. Pou **chak fichye** ki anba a, nan lòd sa a: louvri fichye a, kopye TOUT kontni li, kole l nan **New query**, peze **Run**, tann mesaj **Success**:
   1. `shema.sql`
   2. `migration-yorkide.sql`
   3. `migration-paiement.sql`
   4. `migration-verification-manuelle.sql`
   5. `migration-whatsapp-validation.sql`
   6. `migration-evenements.sql`
   7. `migration-notifications.sql`
   8. `migration-serveur.sql`
   9. `migration-prix-coupons.sql`  (prix + koupon yo)
   10. `migration-final.sql`  ← nouvo (stòk sou sèvè + avi kliyan yo). Kouri l an dènye.
   Si youn bay yon erè wouj, **sispann** la a epi voye m erè a (kopye tèks la).
3. **Authentication → Providers → Email** : dezaktive **Confirm email** epi sove.
4. **Kont admin** : **Authentication → Users → Add user** → mete imèl ak modpas ou, make **Auto Confirm User**. Apre sa, nan **SQL Editor** kouri (ranplase imèl la) :
   `UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb WHERE email = 'imèl-ou@egzanp.com';`
5. **Project Settings → API** : kopye **Project URL** ak kle **anon public**.
   ⚠️ Pa janm kopye kle **service_role** nan sit la.

## B. Kòd la
6. Ouvri `yorkide-config.js`, kole URL la ak kle anon an :
   `url: "https://xxxx.supabase.co"` ak `anonKey: "..."`. Sove.
7. Verifye nimewo yo nan menm fichye a: `YORKIDE_WHATSAPP` (tout bouton WhatsApp yo), epi `YORKIDE_PAY` : MonCash +50939371903, Natcash +50955460832.
   Si URL la oswa kle a vid oswa pa bon, sit la montre "Site en cours de configuration" (pa gen mòd demo ankò).

## C. Mete sit la sou entènèt
8. Ale sou **app.netlify.com/drop** (gratis). Trennen **dosye ORKIDE a** (sa ki gen `index.html` nan rasin li) nan paj la. Netlify ba w yon lyen **https** (egzanp `https://non-ou.netlify.app`). Ou ka chanje non an oswa mete pwòp domèn ou pita.
9. Retounen nan Supabase → **Authentication → URL Configuration** : mete lyen sit ou a nan **Site URL**.

## D. Teste (nan lòd)
10. Louvri sit la sou telefòn ou → **inscription.html** → kreye yon kont kliyan (ou dwe jwenn +500 pwen).
11. Louvri **admin.html** → konekte ak kont admin lan (imèl + modpas Supabase; pa gen kòd demo ankò). Si koneksyon an refize, yon fenèt montre vrè rezon an.
12. Kòm kliyan : mete yon pwodwi nan panye → tcheke total la → eseye koupon `YORKIDE10`. Total la soti nan sèvè a.
13. Fè yon kòmand ak MonCash + kapti ekran → nan Admin → **Commandes & Livraison** ou dwe wè l **En attente** ak kapti a. Valide l oswa rejte l.
14. Teste yon koupon ki pa egziste (`ABC123`) : li dwe di "invalide".
15. Pou chanje yon pri: Supabase → **Table Editor → products** → chanje `price_usd` (oswa `wholesale_tiers`) → rechaje sit la.

## E. Apre sa (opsyonèl, sit la mache san yo)
- Notifikasyon SMS/WhatsApp/push : swiv seksyon "Notifications automatiques" nan `INSTALLATION-VERIFICATION.md` (Twilio, kle VAPID, fonksyon `notify-due-events`).
- Tiraj samdi a : pibliye wou a nan **Admin → Tirage** pi ta **jou anvan** samdi a.
- Sekirite : mete yon modpas solid sou kont admin lan, aktive 2FA sou kont Supabase ou, epi fè yon backup (Project Settings → Database → Backups) regilyèman.
