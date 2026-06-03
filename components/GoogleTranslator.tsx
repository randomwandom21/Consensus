import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Globe, Check, ChevronDown, Search, X } from 'lucide-react';

interface Language {
  code: string;
  name: string;
  nativeName: string;
}

const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
];

export const GoogleTranslator: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentLang, setCurrentLang] = useState('en');
  const [isScriptLoaded, setIsScriptLoaded] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Helper to read cookie values
  const getCookieVal = (name: string): string | null => {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) {
      return parts.pop()?.split(';').shift() || null;
    }
    return null;
  };

  // Extract selected language from 'googtrans' cookie
  const getSelectedLang = (): string => {
    const cookie = getCookieVal('googtrans');
    if (cookie) {
      const parts = cookie.split('/');
      if (parts.length >= 3) {
        return parts[2];
      }
    }
    return 'en';
  };

  useEffect(() => {
    // 1. Initialize current language state from cookie
    setCurrentLang(getSelectedLang());

    // 2. Define global Google Translate element init callback
    (window as any).googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement({
        pageLanguage: 'en',
        autoDisplay: false,
      }, 'google_translate_element');
      setIsScriptLoaded(true);
    };

    // 3. Inject Google Translate script dynamically if not present
    if (!document.getElementById('google-translate-script')) {
      const script = document.createElement('script');
      script.id = 'google-translate-script';
      script.type = 'text/javascript';
      script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
      document.body.appendChild(script);
    } else {
      setIsScriptLoaded(true);
    }

    // 4. Inject dynamic styles to cleanly hide Google Translate default banners and tooltips
    const styleId = 'google-translate-overrides';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.innerHTML = `
        /* Hide dynamic iframe banner */
        .goog-te-banner-frame,
        .goog-te-banner-frame.skiptranslate,
        iframe.skiptranslate,
        .goog-te-banner {
          display: none !important;
          visibility: hidden !important;
          height: 0 !important;
          width: 0 !important;
        }
        body {
          top: 0px !important;
          position: static !important;
        }
        /* Hide widget gadget completely */
        .goog-te-gadget {
          display: none !important;
        }
        /* Hide tooltips and hover highlights */
        #goog-gt-tt,
        .goog-te-balloon-frame,
        .goog-tooltip,
        .goog-tooltip:hover {
          display: none !important;
          visibility: hidden !important;
        }
        .goog-text-highlight {
          background-color: transparent !important;
          background: transparent !important;
          box-shadow: none !important;
          pointer-events: none !important;
        }
        /* Prevent layout shift */
        html {
          height: 100% !important;
        }
      `;
      document.head.appendChild(style);
    }

    // 5. Click outside handler to close dropdown
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const changeLanguage = (langCode: string) => {
    // Write cookies for various potential domains
    const domains = [
      '',
      `domain=${window.location.hostname};`,
      `domain=.${window.location.hostname.replace(/^www\./, '')};`
    ];
    
    domains.forEach(domain => {
      document.cookie = `googtrans=/en/${langCode}; path=/; ${domain}`;
    });

    setCurrentLang(langCode);
    setIsOpen(false);

    // Try to programmatically select native Google select box
    const selectEl = document.querySelector('.goog-te-combo') as HTMLSelectElement | null;
    if (selectEl) {
      selectEl.value = langCode;
      selectEl.dispatchEvent(new Event('change'));
    } else {
      // Fallback reload so page initializes with the new cookie state
      window.location.reload();
    }
  };

  const activeLanguage = LANGUAGES.find(l => l.code === currentLang) || LANGUAGES[0];

  const filteredLanguages = LANGUAGES.filter(l => 
    l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.nativeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.code.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div id="translator-root" className="relative" ref={dropdownRef}>
      {/* Hidden container where the library initializes */}
      <div id="google_translate_element" className="hidden absolute h-0 w-0 opacity-0 pointer-events-none" />

      {/* Dropdown Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-400 dark:focus:ring-violet-500 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-900 border border-slate-200/50 dark:border-slate-800 bg-white/40 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 transition-colors"
        id="translator-toggle"
        title="Translate Website"
      >
        <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        <span className="text-xs font-semibold tracking-wide uppercase max-w-[80px] truncate sm:max-w-none">
          {activeLanguage.nativeName}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Language Options Dropdown Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden outline-none"
            id="translator-dropdown"
          >
            {/* Search Input Bar */}
            <div className="p-3 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center gap-2 bg-slate-50/50 dark:bg-slate-900/50 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-6" />
              <input
                type="text"
                placeholder="Search languages..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full text-xs py-2 pl-8 pr-8 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-1 focus:ring-violet-500 font-medium"
                autoFocus
                id="translator-search"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-5 p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-850 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Language Scrollable List */}
            <div className="max-h-60 overflow-y-auto scrollbar-none py-1">
              {filteredLanguages.length > 0 ? (
                filteredLanguages.map(lang => {
                  const isSelected = lang.code === currentLang;
                  return (
                    <button
                      key={lang.code}
                      onClick={() => changeLanguage(lang.code)}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-left text-xs transition-colors duration-150 ${
                        isSelected
                          ? 'bg-violet-50 dark:bg-violet-950/30 text-violet-600 dark:text-violet-400 font-bold'
                          : 'text-slate-600 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-950 dark:hover:text-slate-100'
                      }`}
                      id={`translator-lang-${lang.code}`}
                    >
                      <div className="flex flex-col">
                        <span className="font-semibold">{lang.nativeName}</span>
                        {lang.name !== lang.nativeName && (
                          <span className="text-[10px] opacity-60 font-medium mt-0.5">{lang.name}</span>
                        )}
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-violet-500" />}
                    </button>
                  );
                })
              ) : (
                <div className="px-4 py-6 text-center text-xs text-slate-400 dark:text-slate-600">
                  No languages found
                </div>
              )}
            </div>

            {/* Quick Reset Footer */}
            {currentLang !== 'en' && (
              <div className="bg-slate-50/50 dark:bg-slate-950/20 border-t border-slate-100 dark:border-slate-800/40 p-2 text-center">
                <button
                  onClick={() => changeLanguage('en')}
                  className="text-[10px] text-violet-600 hover:text-violet-750 font-bold uppercase tracking-wider"
                  id="translator-reset"
                >
                  Reset to Original (English)
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
