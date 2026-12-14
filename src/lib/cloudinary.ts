/**
 * Insère une transformation Cloudinary (redimensionnement + compression) dans une URL de photo déjà
 * hébergée sur Cloudinary (voir `MediaUploadService#upload` côté backend) — sans ça, un badge affiche
 * la photo originale en pleine résolution (souvent plusieurs Mo) même dans une vignette de 2 cm, et
 * une planche de plusieurs dizaines d'élèves télécharge d'un coup autant de photos pleine taille
 * (§retour censeur : "ça consomme trop la connexion", et l'impression qui ne fait que tourner — tout
 * ce poids à charger avant que le navigateur puisse lancer l'impression). No-op sur toute URL qui
 * n'est pas une URL Cloudinary `/image/upload/...` (ex. logo déjà en cache, URL d'un autre service).
 */
export function cloudinaryThumb(url: string | null | undefined, size = 200): string | null | undefined {
  if (!url) return url;
  const marker = "/image/upload/";
  const i = url.indexOf(marker);
  if (i === -1) return url;
  const head = url.slice(0, i + marker.length);
  const tail = url.slice(i + marker.length);
  return `${head}c_fill,g_face,h_${size},w_${size},q_auto,f_auto/${tail}`;
}
