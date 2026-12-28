import {Globe} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {CURRENCY_META, LANGUAGE_META, type CurrencyCode, type LanguageCode} from '../../lib/i18n';

export function LocaleCurrencySelector({dark = false}: {dark?: boolean}) {
  const {currency, setCurrency, language, setLanguage} = useApp();

  const selectClass = dark
    ? 'rounded-lg border border-white/15 bg-black/25 px-1.5 py-1 sm:px-2 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-slate-200 focus:border-blue-400 focus:outline-none'
    : 'rdx-input rounded-lg px-1.5 py-1 sm:px-2 sm:py-1.5 text-[11px] sm:text-xs font-semibold';

  return (
    <div className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
      <Globe
        className={`hidden h-3.5 w-3.5 shrink-0 sm:block ${dark ? 'text-slate-400' : 'rdx-muted'}`}
        aria-hidden="true"
      />
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
        aria-label="Select currency"
        className={selectClass}
      >
        {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
      </select>
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as LanguageCode)}
        aria-label="Select language"
        className={selectClass}
      >
        {(Object.keys(LANGUAGE_META) as LanguageCode[]).map((code) => (
          <option key={code} value={code}>
            {LANGUAGE_META[code].native}
          </option>
        ))}
      </select>
    </div>
  );
}
