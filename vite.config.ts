import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Alias, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleApi } from './server/api.ts';
import { authGate } from './server/auth.ts';

// API цен mc.ru, ИИ и истории прямо в dev-сервере — второй процесс не нужен. Вход по паролю — только если
// SITE_PASSWORD задан (в .env или окружении); без него в разработке сайт открыт
const api = (): Plugin => ({
  name: 'metal-calc-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (await authGate(req, res)) return;
      if (!(await handleApi(req, res))) next();
    });
  },
});

// Radix — одна копия каждого пакета @radix-ui/* на всё приложение. cmdk тянет свежие react-dialog и react-primitive,
// а radix-ui закрепляет точные версии, и npm кладёт копии внутрь пакетов. У каждой копии свой стек слоёв: всплывающее
// окно в диалоге не получает фокус и щелчки, Esc закрывает и сам диалог. Берём копию, закреплённую radix-ui, если она
// есть, иначе верхнюю — без правки зависимостей
function radixAliases(): Alias[] {
  const nm = fileURLToPath(new URL('./node_modules', import.meta.url));
  const top = join(nm, '@radix-ui');
  const pinned = join(nm, 'radix-ui', 'node_modules', '@radix-ui');
  if (!existsSync(top)) return [];
  return readdirSync(top, { withFileTypes: true })
    .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && /^[\w-]+$/.test(d.name))
    .map(({ name }) => ({
      find: new RegExp(`^@radix-ui/${name}$`),
      replacement: existsSync(join(pinned, name)) ? join(pinned, name) : join(top, name),
    }));
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), api()],
  resolve: {
    alias: [
      // @/… → src/… (как "paths" в tsconfig.json; так импортируют компоненты shadcn/ui)
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      ...radixAliases(),
    ],
  },
  server: { port: 5173, open: false },
  build: {
    rolldownOptions: {
      output: {
        // Библиотеки — отдельными файлами: после выкладки новой версии браузер берёт их из кэша и качает только код
        // приложения. pdf.js сюда не входит — он грузится лениво, при первом PDF; three.js с React Three Fiber и их
        // зависимости — тоже: только с видом «3D» в гибах (src/components/position/FoldPanel.tsx)
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 20 },
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/](?!(pdfjs-dist|three|@react-three|its-fine|suspend-react|react-use-measure|zustand|use-sync-external-store|buffer|base64-js|ieee754)[\\/])/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
