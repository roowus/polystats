import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ExternalLink,
  Key,
  Hash,
  Trophy,
  Share2,
  Lock,
  TriangleAlert,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';

import Navigation from '@/components/Navigation';
import { PageShell, PageTitle, Panel } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { SectionHeader } from '@/components/ui/section-header';

/** One numbered instruction row, shared by both step lists. */
function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="font-game min-w-[24px] text-lg font-bold text-[#bed8f7]">{n}.</span>
      <div>
        <p className="mb-1 font-semibold text-white">{title}</p>
        <div className="text-base text-zinc-300">{children}</div>
      </div>
    </li>
  );
}

const POLYTRACK_URL = 'https://www.kodub.com/apps/polytrack';

const HowToUse = () => {
  const navigate = useNavigate();

  return (
    <>
      <Navigation />
      <PageShell>
        <PageTitle
          title="How to Use Polystats"
          subtitle="Learn how to get started with Polystats and make the most of your Polytrack analytics experience."
        />

        <div className="space-y-6">
          <Panel className="overflow-hidden">
            <SectionHeader>Getting Started</SectionHeader>
            <div className="space-y-8 p-6">
              <p className="text-base leading-relaxed text-zinc-300">
                Polystats uses two primary types of identifiers to access player data:{' '}
                <strong className="text-white">User ID</strong> and{' '}
                <strong className="text-white">User Token</strong> (also known as User Key). These
                identifiers allow you to view detailed statistics, leaderboard positions, and
                performance analytics.
              </p>

              {/* User ID */}
              <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
                  <Hash className="h-6 w-6 text-[#bed8f7]" aria-hidden />
                  Getting Your User ID
                </h2>

                <p className="text-base text-zinc-300">
                  Your User ID is a unique identifier used across Polystats to retrieve your player
                  statistics. Follow these steps to obtain it:
                </p>

                <ol className="space-y-4">
                  <Step n={1} title="Navigate to the Utils page">
                    Click on "Utils" in the navigation menu at the top of the page.
                  </Step>
                  <Step n={2} title="Choose your input method">
                    <p>You can retrieve your User ID by either:</p>
                    <ul className="mt-2 ml-4 list-disc list-inside space-y-1">
                      <li>
                        Entering your <strong className="text-white">User Token</strong>{' '}
                        (recommended)
                      </li>
                      <li>
                        Selecting a track and entering your{' '}
                        <strong className="text-white">Rank</strong> on that track
                      </li>
                    </ul>
                  </Step>
                  <Step n={3} title="Copy your User ID">
                    Once retrieved, your User ID will be displayed. Click the copy button to save it
                    for use in other Polystats features.
                  </Step>
                </ol>

                <Button onClick={() => navigate('/utils')} className="mt-2">
                  Go to Utils Page <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </section>

              {/* User Token */}
              <section className="space-y-4 border-t-2 border-white/12 pt-8">
                <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
                  <Key className="h-6 w-6 text-[#bed8f7]" aria-hidden />
                  Getting Your User Token
                </h2>

                <p className="text-base text-zinc-300">
                  Your User Token is a private key provided by Polytrack that authenticates your
                  identity. Here's how to find it:
                </p>

                <ol className="space-y-4">
                  <Step n={1} title="Visit Polytrack">
                    Go to{' '}
                    <a
                      href={POLYTRACK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#bed8f7] hover:underline"
                    >
                      kodub.com/apps/polytrack
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </Step>
                  <Step n={2} title="Access your profile">
                    Navigate to your profile section in Polytrack.
                  </Step>
                  <Step n={3} title="Export your profile">
                    Select a profile and click the <strong className="text-white">Export</strong>{' '}
                    button. A disclaimer will appear.
                  </Step>
                  <Step n={4} title="Copy your token">
                    Your User Token will be displayed. Copy it and use it in Polystats to access your
                    statistics.
                  </Step>
                </ol>
              </section>
            </div>
          </Panel>

          {/* Features */}
          <Panel className="overflow-hidden">
            <SectionHeader>
              <span className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[#bed8f7]" aria-hidden />
                Using Polystats Features
              </span>
            </SectionHeader>
            <div className="grid gap-4 p-6 md:grid-cols-3">
              <div className="space-y-2 border-2 border-white/12 p-4">
                <h3 className="text-lg font-semibold text-white">Leaderboards</h3>
                <p className="text-base text-zinc-300">
                  View global rankings for any track. Enter a User ID or User Token to highlight your
                  position.
                </p>
                <Button variant="link" onClick={() => navigate('/leaderboard')} className="px-0">
                  View Leaderboards <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>

              <div className="space-y-2 border-2 border-white/12 p-4">
                <h3 className="text-lg font-semibold text-white">User Stats</h3>
                <p className="text-base text-zinc-300">
                  Access comprehensive statistics including personal bests, averages, and performance
                  trends.
                </p>
                <Button variant="link" onClick={() => navigate('/user')} className="px-0">
                  View User Stats <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>

              <div className="space-y-2 border-2 border-white/12 p-4">
                <h3 className="text-lg font-semibold text-white">Utilities</h3>
                <p className="text-base text-zinc-300">
                  Convert between User Tokens and User IDs, and access other helpful tools.
                </p>
                <Button variant="link" onClick={() => navigate('/utils')} className="px-0">
                  Access Utils <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
            </div>
          </Panel>

          {/* Sharing */}
          <Panel className="overflow-hidden">
            <SectionHeader>
              <span className="flex items-center gap-2">
                <Share2 className="h-5 w-5 text-[#bed8f7]" aria-hidden />
                Sharing Your Stats
              </span>
            </SectionHeader>
            <div className="space-y-4 p-6">
              <p className="text-base text-zinc-300">
                Want to share your Polytrack achievements with friends? Polystats makes it easy!
              </p>

              <div className="space-y-3">
                <h3 className="font-semibold text-white">How it works:</h3>
                <ol className="space-y-2 text-base text-zinc-300">
                  <li className="flex gap-2">
                    <span className="font-semibold text-[#bed8f7]">1.</span>
                    <span>
                      Search for your stats on the <strong className="text-white">Leaderboard</strong>{' '}
                      page using your User ID or User Token
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-semibold text-[#bed8f7]">2.</span>
                    <span>The URL will automatically update with your stats information</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-semibold text-[#bed8f7]">3.</span>
                    <span>Simply copy and share the URL - anyone who opens it will see your stats!</span>
                  </li>
                </ol>

                <div className="mt-4 flex items-start gap-2 border-2 border-white/12 bg-[#1a2450] px-3 py-2">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#bed8f7]" aria-hidden />
                  <p className="text-base text-zinc-200">
                    <strong className="text-white">Privacy Note:</strong> If you enter a User Token,
                    it's automatically converted to a User ID before being added to the URL. This means
                    your private token is never exposed in shareable links!
                  </p>
                </div>
              </div>
            </div>
          </Panel>

          {/* Privacy & Beta */}
          <div className="space-y-4">
            <Panel className="p-6">
              <h3 className="mb-3 flex items-center gap-2 text-xl font-bold text-white">
                <Lock className="h-5 w-5 text-[#bed8f7]" aria-hidden /> Privacy &amp; Security
              </h3>
              <p className="text-base text-zinc-300">
                <strong className="text-white">
                  Polystats does not store, save, or share any of your user data.
                </strong>{' '}
                All data is fetched directly from the Polytrack API in real-time and is never saved to
                our servers. Your User Token and User ID are only used for querying the API.
              </p>
            </Panel>

            <Panel className="p-6">
              <h3 className="mb-3 flex items-center gap-2 text-xl font-bold text-white">
                <TriangleAlert className="h-5 w-5 text-[#d9b878]" aria-hidden /> Beta Notice
              </h3>
              <p className="text-base text-zinc-300">
                Polystats is currently in beta and may have bugs or incomplete features. If you
                encounter any issues or have suggestions for improvement, please contact{' '}
                <strong className="text-white">roowus</strong> on Discord.
              </p>
            </Panel>
          </div>

          {/* Footer */}
          <div className="space-y-3 pt-8 text-center">
            <p className="text-base text-zinc-400">Ready to explore your stats?</p>
            <div className="flex justify-center gap-4">
              <Button variant="ghost" onClick={() => navigate('/')}>
                <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Home
              </Button>
              <Button onClick={() => navigate('/user')}>
                Get Started <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      </PageShell>
    </>
  );
};

export default HowToUse;
