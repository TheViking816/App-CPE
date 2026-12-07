import { ExternalLink } from 'lucide-react';

export default function PersonalPortalLinkForm({ token, section, label, className = 'personal-portal-link', onSubmit }) {
  // Android can open a new app window without forwarding the form's POST.
  const target = /Android/i.test(navigator.userAgent) ? '_self' : '_blank';
  const isContracting = section === 'donde-voy';

  return <form className={className} action={isContracting ? '/api/donde-voy' : '/api/noray-section'} method="post" target={target} rel="noopener noreferrer" onSubmit={onSubmit}>
    <input type="hidden" name="token" value={token} />
    {!isContracting && <input type="hidden" name="section" value={section} />}
    <button type="submit">{label} <ExternalLink size={15} aria-hidden="true" /></button>
  </form>;
}
