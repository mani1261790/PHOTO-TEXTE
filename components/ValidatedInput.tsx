'use client';

import { type ComponentProps, useId, useState } from 'react';
import { useLanguage } from '@/components/LanguageProvider';

export function ValidatedInput(props: ComponentProps<'input'>) {
  const { language } = useLanguage();
  const fr = language === 'fr';
  const id = useId();
  const [issue, setIssue] = useState<'empty' | 'email' | 'short' | null>(null);
  const message = {
    empty: fr ? 'Ce champ est obligatoire.' : '入力してください。',
    email: fr ? 'Saisissez une adresse e-mail valide.' : 'メールアドレスの形式を確認してください。',
    short: fr ? `Saisissez au moins ${props.minLength} caractères.` : `${props.minLength}文字以上で入力してください。`
  };

  return (
    <>
      <input
        {...props}
        aria-invalid={issue ? true : undefined}
        aria-describedby={issue ? id : undefined}
        onInvalid={(event) => {
          event.preventDefault();
          const field = event.currentTarget;
          setIssue(field.validity.valueMissing ? 'empty' : field.validity.tooShort ? 'short' : 'email');
          if (field === field.form?.querySelector(':invalid')) field.focus();
        }}
        onChange={(event) => {
          setIssue(null);
          props.onChange?.(event);
        }}
      />
      {issue && <span className="field-error" role="alert" id={id}>{message[issue]}</span>}
    </>
  );
}
