import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PHOTO-TEXTE',
    short_name: 'PHOTO-TEXTE',
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f6f9',
    theme_color: '#213586',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png'
      },
      {
        src: '/icon.png',
        sizes: '512x512',
        type: 'image/png'
      }
    ]
  };
}
