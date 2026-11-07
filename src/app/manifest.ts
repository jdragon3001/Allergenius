import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Allergenius',
    short_name: 'Allergenius',
    start_url: '/admin',
    display: 'standalone',
    background_color: '#fafaf9',
    theme_color: '#0f766e',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
