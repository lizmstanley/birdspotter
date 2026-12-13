import { useSyncExternalStore } from 'react';
import { DisclosureMarker } from './DisclosureMarker.tsx';
import { chooseInstallOffer, isRunningInstalled } from './installOffer.ts';
import type { InstallPromptStore } from './installPrompt.ts';
import { appleInstallSteps } from './installSteps.ts';
import { launchInstalledApp } from './launchInstalledApp.ts';

interface AppleInstallStepsListProps {
  readonly appName: string;
  /** Sentences on what the installed app holds and what to enter again in it, on iPhone and iPad. */
  readonly afterInstall: string;
}

interface InstallBannerProps extends AppleInstallStepsListProps {
  readonly installPrompt: InstallPromptStore;
}

/** The numbered Home Screen steps for iPhone and iPad. */
export function AppleInstallStepsList({ appName, afterInstall }: AppleInstallStepsListProps) {
  return (
    <ol className="birding-install-list">
      {appleInstallSteps(appName, afterInstall).map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}

export function InstallBanner({ appName, afterInstall, installPrompt }: InstallBannerProps) {
  const hasInstallPrompt = useSyncExternalStore(installPrompt.subscribe, installPrompt.hasPrompt);
  const isJustInstalled = useSyncExternalStore(installPrompt.subscribe, installPrompt.isInstalled);
  const offer = chooseInstallOffer({
    isRunningInstalled: isRunningInstalled(window),
    hasInstallPrompt,
    isJustInstalled,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });

  if (offer === 'install-button') {
    return (
      <div className="birding-install">
        <span>Install {appName} on this device.</span>
        <button type="button" onClick={() => void installPrompt.install()}>
          Install
        </button>
      </div>
    );
  }
  if (offer === 'open-installed') {
    return (
      <div className="birding-install" role="status">
        <span>
          {appName} is installed. Tap Open. If nothing happens, open {appName} from your home screen.
        </span>
        <button type="button" onClick={() => launchInstalledApp(window)}>
          Open
        </button>
      </div>
    );
  }
  if (offer === 'ios-steps') {
    return (
      <div className="birding-install">
        <details className="birding-disclosure">
          <summary>
            <DisclosureMarker />
            <span>Install {appName} on this device. How to install</span>
          </summary>
          <AppleInstallStepsList appName={appName} afterInstall={afterInstall} />
        </details>
      </div>
    );
  }
  return null;
}
