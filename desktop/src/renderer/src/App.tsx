import { Shell } from './components/Shell';
import { useApp } from './lib/store';
import { Deck } from './screens/deck/Deck';
import { Desk } from './screens/desk/Desk';
import { Onboarding } from './screens/onboarding/Onboarding';
import { Sent } from './screens/sent/Sent';
import { Settings } from './screens/settings/Settings';
import { Voices } from './screens/voices/Voices';

export function App() {
  const ready = useApp((s) => s.ready);
  const onboarded = useApp((s) => s.settings.onboarded);
  const view = useApp((s) => s.view);

  if (!ready) return <div className="win" />;
  if (!onboarded) return <Onboarding />;
  return (
    <Shell>
      {view === 'desk' ? <Desk /> : null}
      {view === 'deck' ? <Deck /> : null}
      {view === 'voices' ? <Voices /> : null}
      {view === 'sent' ? <Sent /> : null}
      {view === 'settings' ? <Settings /> : null}
    </Shell>
  );
}
