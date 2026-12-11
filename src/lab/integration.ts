import type { AstroIntegration } from 'astro';

/** Registers the lab route for `astro dev` only, so production builds never see it. */
export function lab(): AstroIntegration {
  return {
    name: 'lab',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command !== 'dev') return;
        injectRoute({ pattern: '/lab', entrypoint: 'src/lab/index.astro' });
      },
    },
  };
}
