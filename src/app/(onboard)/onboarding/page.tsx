import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { onboardingGuard } from '@/server/billing/guard';
import { BillingSettings } from '@/features/billing/BillingSettings';
import { SignedInFooter } from '@/features/billing/SignedInFooter';
import { OnboardingStage } from '@/features/onboarding/OnboardingStage';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Set up your business · Radar' };
// Signed-in onboarding (journey B, and a returning user's unsaved draft). A guest goes back to /start.
export default async function Page({ searchParams }: { searchParams: Promise<{ domain?: string | string[]; billing?: string }> }) {
  const d = (await searchParams).domain;
  const g = await onboardingGuard(typeof d === 'string' ? d : null);
  if ('redirect' in g) redirect(g.redirect);
  if ((await searchParams).billing === '1' && g.props.byok?.connected) {
    return <main className="col" style={{ width: 'min(680px, 90%)', margin: '56px auto', gap: 20 }}>
      <a className="small" href="/onboarding">Back to setup</a>
      <h1 className="h1">Billing</h1>
      <BillingSettings />
      <SignedInFooter email={g.props.user?.email} />
    </main>;
  }
  return <Suspense><OnboardingStage {...g.props} /></Suspense>;
}
