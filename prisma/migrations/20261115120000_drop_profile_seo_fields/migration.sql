-- Retire les champs SEO personnalisables du profil : le titre et la
-- description de la page sont désormais toujours dérivés du nom affiché et de
-- la bio (voir generateMetadata dans app/[username]/page.tsx). Personne ne les
-- remplissait, et deux colonnes en moins sur la requête de rendu du profil.
ALTER TABLE "Profile" DROP COLUMN IF EXISTS "seoTitle";
ALTER TABLE "Profile" DROP COLUMN IF EXISTS "seoDescription";
