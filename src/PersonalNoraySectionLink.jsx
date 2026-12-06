import { useEffect, useState } from 'react';
import PersonalPortalLinkForm from './PersonalPortalLinkForm.jsx';
import { canOpenNorayLinks, supabase } from './supabaseClient.js';

export default function PersonalNoraySectionLink({ session, section, label, className = 'rest-portal-availability-link', cardTitle }) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    setAvailable(false);
    Promise.allSettled([
      supabase.rpc('app_cpe_has_manual_noray_section_link', { p_token: session.token, p_section: 'dobles' }),
      supabase.rpc('app_cpe_has_manual_noray_section_link', { p_token: session.token, p_section: 'vacaciones' }),
      supabase.rpc('app_cpe_has_manual_donde_voy_link', { p_token: session.token }),
      canOpenNorayLinks({ token: session.token })
    ]).then((results) => {
      if (!active) return;
      setAvailable(results.some((result, index) => result.status === 'fulfilled'
        && (index === 3 ? result.value === true : !result.value.error && result.value.data === true)));
    });
    return () => { active = false; };
  }, [session?.token]);

  if (!available) return null;
  const link = <PersonalPortalLinkForm token={session.token} section={section} label={label} className={className} />;
  return cardTitle ? <section className="manual-panel manual-profile-settings manual-profile-name"><h2>{cardTitle}</h2>{link}</section> : link;
}
