import { useId, useState } from 'react';
import './RefillUpdates.css';

export default function RefillUpdates() {
  const inputId = useId();
  const [status, setStatus] = useState('ready');

  async function subscribe(event) {
    event.preventDefault();
    if (status === 'sending' || status === 'saved') return;
    if (import.meta.env.DEV) {
      setStatus('preview');
      return;
    }

    const email = new FormData(event.currentTarget).get('email');
    setStatus('sending');
    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/join-waitlist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ email, source: 'refill-interest' }),
      });
      if (!response.ok) throw new Error('Signup failed');
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }

  return (
    <section className="refill-updates ph-no-capture" id="refill-updates" aria-labelledby={`${inputId}-title`}>
      <div>
        <h2 id={`${inputId}-title`}>Find out when refills launch</h2>
        <p>Sign up for an email when SOLUM refills are available.</p>
      </div>
      {status === 'saved' ? <p role="status">You’re on the refill list.</p> : (
        <form onSubmit={subscribe}>
          <label htmlFor={inputId}>Email address</label>
          <div className="refill-updates-fields">
            <input id={inputId} name="email" type="email" autoComplete="email" required disabled={status === 'sending'} />
            <button type="submit" disabled={status === 'sending'}>{status === 'sending' ? 'Saving…' : 'Notify me'}</button>
          </div>
          {status === 'preview' && <p role="status">Local preview. Signup is disabled here.</p>}
          {status === 'error' && <p role="alert">We couldn’t save your signup. Try again.</p>}
        </form>
      )}
    </section>
  );
}
