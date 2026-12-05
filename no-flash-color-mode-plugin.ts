import type {LoadContext, PluginModule} from '@docusaurus/types';

type ThemeConfigWithColorMode = {
    colorMode?: {
        defaultMode?: string;
        disableSwitch?: boolean;
        respectPrefersColorScheme?: boolean;
    };
    announcementBar?: unknown;
};

// Hides the page until <html data-theme> is set, so the first paint already
// has the right color mode.
//
// The script resolves the theme exactly like the one @docusaurus/theme-classic
// inlines (query string, then the namespaced storage key, then the system or
// default mode), so both always agree. It must run while the <head> is parsed:
// data-cfasync="false" keeps Cloudflare Rocket Loader from deferring it, which
// would leave the whole page hidden until Rocket Loader's own script loads.
//
// Because the page is now visible before Rocket Loader replays the other
// scripts, this one also applies theme-classic's announcement bar flag;
// otherwise a bar the visitor dismissed would show, then vanish and shift the page.
const noFlashColorModePlugin: PluginModule<void> = (context: LoadContext) => {
    const themeConfig = (context.siteConfig.themeConfig ?? {}) as ThemeConfigWithColorMode;
    const defaultMode = themeConfig.colorMode?.defaultMode ?? 'light';
    const respectPrefers = themeConfig.colorMode?.respectPrefersColorScheme ?? false;
    const userConfigurable = !(themeConfig.colorMode?.disableSwitch ?? false);
    // Docusaurus stores the choice under `theme` plus a per-site namespace.
    const storageType = context.siteStorage.type;
    const storageKey = `theme${context.siteStorage.namespace}`;
    // Same key and attribute as theme-classic's announcement bar script.
    const announcementBarKey = themeConfig.announcementBar
        ? `docusaurus.announcement.dismiss${context.siteStorage.namespace}`
        : null;

    return {
        name: 'no-flash-color-mode-plugin',
        injectHtmlTags() {
            return {
                headTags: [
                    {
                        tagName: 'style',
                        innerHTML: 'html { visibility: hidden; } html[data-theme] { visibility: visible; }',
                    },
                    {
                        // Without JavaScript nothing sets data-theme, so show the page anyway.
                        tagName: 'noscript',
                        innerHTML: '<style>html { visibility: visible; }</style>',
                    },
                    {
                        tagName: 'script',
                        attributes: {'data-cfasync': 'false'},
                        innerHTML: `(function() {
  var defaultMode = ${JSON.stringify(defaultMode)};
  var respectPrefersColorScheme = ${respectPrefers};
  var userConfigurable = ${userConfigurable};
  function getQueryStringTheme() {
    try {
      return new URLSearchParams(window.location.search).get('docusaurus-theme');
    } catch (e) {
      return null;
    }
  }
  function getStoredTheme() {
    try {
      return window[${JSON.stringify(storageType)}].getItem(${JSON.stringify(storageKey)});
    } catch (e) {
      return null;
    }
  }
  function getSystemTheme() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
    var chosenTheme = userConfigurable ? (getQueryStringTheme() || getStoredTheme()) : null;
    var theme = chosenTheme || (respectPrefersColorScheme ? getSystemTheme() : defaultMode);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-theme-choice', chosenTheme || (respectPrefersColorScheme ? 'system' : defaultMode));
    document.documentElement.style.colorScheme = theme;
    if (document.body) {
      document.body.style.colorScheme = theme;
    }
    var announcementBarKey = ${JSON.stringify(announcementBarKey)};
    if (announcementBarKey) {
      var dismissed = false;
      try {
        dismissed = localStorage.getItem(announcementBarKey) === 'true';
      } catch (e) {}
      document.documentElement.setAttribute('data-announcement-bar-initially-dismissed', dismissed);
    }

    var observer = new MutationObserver(function() {
      var newTheme = document.documentElement.getAttribute('data-theme');
      if (newTheme) {
        document.documentElement.style.colorScheme = newTheme;
        if (document.body) {
          document.body.style.colorScheme = newTheme;
        }
      }
    });

    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  })();`,
                    },
                ],
            };
        },
    };
};

export default noFlashColorModePlugin;
