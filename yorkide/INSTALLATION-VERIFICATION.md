# Yorkide — vérification manuelle des paiements (sans ANTHROPIC_API_KEY)

## Comment ça marche
1. Le client choisit MonCash ou Natcash, paie, puis envoie la capture d'écran avec sa commande.
2. La commande apparaît dans **Admin > Commandes & Livraison** avec le statut **En attente** (pastille rouge + bandeau + son).
3. Vous ouvrez **🖼️ Voir la capture** et comparez : montant exact, votre numéro, date du jour.
4. **✅ Valider** → statut *Validée* · **❌ Refuser** → statut *Rejetée* (le client est prévenu, ses points sont rendus).
5. Ensuite vous changez le statut : *En préparation* → *En livraison* → *Livré*. Le client voit chaque changement dans « Suivi de commande » et reçoit une petite fenêtre.

## À faire une seule fois
1. Supabase > SQL Editor : lancer dans l'ordre `shema.sql`, `migration-yorkide.sql`, `migration-paiement.sql`, `migration-verification-manuelle.sql`, `migration-whatsapp-validation.sql`, `migration-evenements.sql`, `migration-notifications.sql`, puis **`migration-serveur.sql`** (NOUVEAU : comptes, points, tirage du samedi, sécurité). Puis **`migration-prix-coupons.sql`** (NOUVEAU : catalogue et prix dans la base, coupons, vérification du total par le serveur).
   Puis **Authentication > Providers > Email : désactivez « Confirm email »** (les clients se connectent avec leur numéro + mot de passe).
2. Créer votre compte admin (Authentication > Users) puis lancer la ligne `UPDATE auth.users ... 'admin'` qui est dans `migration-yorkide.sql`.
3. Remplir `yorkide-config.js` (url + anonKey). Avec Supabase, le code « 123456 » ne fonctionne plus : seul votre compte admin entre.
4. Ne PAS déployer d'ancienne fonction `verify-payment` et ne PAS créer de secret ANTHROPIC_API_KEY (supprimés).

## Alertes de nouvelle commande
Le bot Telegram a été retiré (plus de fonction `notify-order`, plus de secrets Telegram). L'alerte (son, bandeau rouge, notification du navigateur) fonctionne directement sur le site quand la page **Admin** est ouverte sur votre téléphone ou ordinateur. Si vous aviez déjà déployé `notify-order`, supprimez-la : `supabase functions delete notify-order`.

## Tirage du samedi (côté serveur)
- Le tirage est ouvert **seulement le samedi** (heure d'Haïti), **1 lancer par compte et par samedi** (+1 si la roue donne « Lancer gratuit »). Le cadeau est tiré **par le serveur** (`spin_wheel`) : points, coupon personnel (`TIR-XXXXXXXX`, 30 jours, 1 usage) ou cadeau (`YK-GIFT-…`) sont enregistrés en base. Modifier le navigateur ne donne rien.
- Les cadeaux de la roue se publient dans **Admin > Tirage**, **au plus tard la veille** du samedi : dès que le samedi commence, la roue de ce jour est verrouillée (une seule roue par samedi). Les chances (%) ne sont plus lisibles par le public.
- Si vous ne publiez rien, la roue de la semaine précédente est reprise automatiquement (puis la roue par défaut). Pour l'automatiser : activez `pg_cron` et décommentez les `cron.schedule` de la section 7 de `migration-serveur.sql`.
- Option : rappel « Tirage ouvert » aux clients (push/SMS/WhatsApp) via `notify-due-events` (second `cron.schedule`, corps `{"kind":"saturday"}`). Redéployez-la : `supabase functions deploy notify-due-events --no-verify-jwt`.

## Ce que le serveur contrôle maintenant
- **Compte client** : Supabase Auth (numéro + mot de passe). Avant, la connexion n'exigeait même pas le mot de passe. Bonus de 500 points : une seule fois par numéro, donné par le serveur.
- **Points** : personne (client) ne peut les modifier. Dépense à la commande, limite par événement, remboursement si « Rejetée » et cashback 5 % à la validation : tout est fait par des triggers SQL. Les points affichés dans le navigateur ne sont qu'une copie d'affichage.
- **Admin** : membres, ajustement de points et cadeaux passent par `admin_members`, `admin_adjust_points`, `admin_send_gift` (refusés si le compte n'est pas admin).
- **Failles corrigées** : `register_contact` (n'importe qui pouvait écraser le contact d'un numéro), trafic (insertion libre), captures (upload n'importe où), code de commande forgé (XSS dans la page Admin), numéros de commande prévisibles, 50 points gratuits en vidant le navigateur, bouton « 123456 » en mode Supabase.

## Événements, points et cashback (nouveau)
- **1 point = 0,50 HTG** (partout : panier, checkout, « Vous »). **Cashback : 5 % de chaque achat rendu en points**, crédité quand l'admin valide la commande (livraison exclue du calcul).
- **Admin > Événements** : créer un événement avec date/heure de début et de fin. Deux types : *Réduction sur toutes les commandes* (ex. -30 % le 1er janvier, avec options « pas de points gagnés » et « points non utilisables ») ou *Achat par points* (produits choisis, prix en points auto ou personnalisé).
- Le thème (bannière, couleur, emojis qui tombent) s'applique au site pendant l'événement. Les clients reçoivent une fenêtre au début et à la fin ; l'admin reçoit une alerte quand la page est ouverte.
- **Admin > Membres & Points** : carte « Envoyer un cadeau ou un message à un compte » (points, message, coupon).
- Optionnel (Supabase) : lancer `migration-evenements.sql` pour que les événements soient partagés entre appareils. Sans Supabase, tout reste dans le navigateur (comme les coupons et les points actuels).

## Limite de points, stock et notifications (nouveau)
- **Limite de points** : Admin > Événements. 10 000 pts par client par défaut (modifiable globalement et pour chaque événement « achat par points » ; 0 = sans limite).
- **Stock** : Admin > Stock. Le stock baisse quand une commande est **validée** (revient si elle est rejetée ensuite) et seulement pour les commandes créées après la première ouverture de cet onglet. Produit « Non suivi » = pas de limite. À 0 : « Épuisé », commande impossible.
- **Notifications automatiques (WhatsApp / SMS / push)**, côté serveur :
  1. Supabase SQL Editor : `migration-evenements.sql` puis `migration-notifications.sql`.
  2. Twilio (SMS + WhatsApp) : compte, numéro SMS, et numéro WhatsApp Business. Hors fenêtre de 24 h, WhatsApp exige des **modèles de message approuvés** par Meta : prévoyez cette étape.
  3. Push : générez des clés VAPID (`npx web-push generate-vapid-keys`), mettez la clé PUBLIQUE dans `yorkide-config.js` (`YORKIDE_PUSH.vapidPublicKey`).
  4. `supabase functions deploy notify-due-events --no-verify-jwt`
  5. `supabase secrets set CRON_SECRET=... SITE_URL=https://votre-site.com TWILIO_SID=... TWILIO_TOKEN=... TWILIO_SMS_FROM=+... TWILIO_WA_FROM=whatsapp:+... VAPID_PUBLIC=... VAPID_PRIVATE=... VAPID_SUBJECT=mailto:...`
  6. Activez pg_cron et pg_net, puis décommentez le `cron.schedule` à la fin de `migration-notifications.sql`.
- Les clients reçoivent les messages seulement s'ils ont un compte et ont ouvert le site au moins une fois avec Supabase configuré (leur numéro est alors enregistré). Les SMS et WhatsApp sont payants (Twilio).
- Hébergez sw.js à la racine du site (même dossier que index.html).


## Prix et coupons vérifiés par le serveur (nouveau — `migration-prix-coupons.sql`)
- **Catalogue dans la base** : les 4 produits de `catalogue-data.js` sont copiés dans la table `products` (avec leurs paliers de gros). Avec Supabase, **les prix de la base remplacent ceux du fichier** : pour changer un prix, modifiez `products` (Table Editor) ou ajoutez le produit dans Admin.
- **Le serveur recalcule tout** (fonction `quote_order`) : prix de détail / de gros selon la quantité, coupon, réduction d'événement, points, frais de livraison (table `delivery_zones`, taux HTG/USD dans `site_config`). Le panier et le checkout **affichent le total du serveur avant que le client paie**.
- **À l'enregistrement** (trigger `trg_000_orders_pricing`) : si le total envoyé ≠ le total du serveur, la commande est refusée (`price_mismatch`). Les prix envoyés par le navigateur sont ignorés.
- **Coupons** : plus aucun code écrit en dur dans le navigateur. `YORKIDE300` (300 HTG dès 3 000 HTG) et `YORKIDE10` (-10 %) sont maintenant dans la table `coupons`. Le coupon est vérifié (actif, pas expiré, pas épuisé, bien au bon propriétaire pour un coupon personnel), compté à la commande (`used_count`) et rendu si l'admin met la commande « Rejetée ». Retirer un coupon dans Admin le désactive aussi dans la base.
- **Zone de livraison** : seules les zones de la table `delivery_zones` sont acceptées (« Autre ville » n'y est pas : tarif à déterminer → commande par WhatsApp). Pour ajouter une zone : ajoutez une ligne dans `delivery_zones`.
- La capture de paiement MonCash / Natcash reste **vérifiée à la main par l'admin** (rien ne change).
- Ordre de déploiement : lancez d'abord `migration-prix-coupons.sql`, ensuite publiez les fichiers du site (le site envoie de nouvelles colonnes).
