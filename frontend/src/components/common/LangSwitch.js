import React, { useState } from 'react';
import { getLang, setLang } from '../../utils/i18n';

export default function LangSwitch() {
  const [lang, set] = useState(getLang());
  const pick = (l) => { setLang(l); set(l); };
  return (
    <div className="lang-switch" role="group" aria-label="Language" translate="no">
      <button type="button" lang="en" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => pick('en')}>EN</button>
      <button type="button" lang="hi" className={lang === 'hi' ? 'on' : ''} aria-pressed={lang === 'hi'} onClick={() => pick('hi')}>हिन्दी</button>
    </div>
  );
}
