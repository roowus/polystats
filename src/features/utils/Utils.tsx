import { useState, useCallback } from 'react';
import {
  Search,
  User,
  Copy,
  List,
  Circle,
  CheckCircle,
  Info,
  TriangleAlert,
} from 'lucide-react';

import Navigation from '@/components/Navigation';
import { PageShell, PageTitle, Panel, Spinner, ErrorNote } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { SectionHeader } from '@/components/ui/section-header';
import { CopyButton } from '@/components/ui/copy-button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Track catalog and API client (v6 API) — see src/lib
import { buildLeaderboardUrl, fetchUser, normalizeEntry, sha256Hex, API_VERSION } from '@/lib/polytrack';
import { OFFICIAL_TRACKS, COMMUNITY_TRACKS } from '@/lib/tracks';

const PREDEFINED_TRACKS = [...OFFICIAL_TRACKS, ...COMMUNITY_TRACKS];

interface BasicUserData {
  name: string;
  carColors: string;
  isVerifier: boolean | 'N/A';
}

const Utils = () => {
  const [userInput, setUserInput] = useState('');
  const [userInputType, setUserInputType] = useState<'usertoken' | 'rank'>('usertoken');
  const [trackId, setTrackId] = useState('');
  const [isOtherTrack, setIsOtherTrack] = useState(false);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(null);
  const [basicUserData, setBasicUserData] = useState<BasicUserData | null>(null);
  const [loading, setLoading] = useState(false);
  const [userLoading, setUserLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);

  const fetchAndDisplayUserData = useCallback(async (userId: string, inputToken: string | null = null, rankEntryData: any | null = null) => {
    setUserLoading(true);
    setUserError(null);
    setBasicUserData(null);
    if (!userId) {
      setUserLoading(false);
      return;
    }

    let fetchedBasicData: BasicUserData | null = null;

    if (rankEntryData) {
      fetchedBasicData = {
        name: rankEntryData.name || 'Name Unavailable',
        carColors: rankEntryData.carColors || '',
        isVerifier: 'N/A'
      };
    }

    if (inputToken) {
      try {
        const data = await fetchUser(inputToken);
          if (data) {
            fetchedBasicData = {
              name: data.name || (fetchedBasicData?.name || 'Name Unavailable'),
              carColors: data.carColors || (fetchedBasicData?.carColors || ''),
              isVerifier: data.isVerifier
            };
          } else {
            console.warn("Incomplete data from /user endpoint.");
            if (fetchedBasicData) {
              fetchedBasicData.isVerifier = 'N/A';
            }
          }
      } catch (e) {
        console.error("Error fetching basic user data from /user:", e);
        if (fetchedBasicData) {
          fetchedBasicData.isVerifier = 'N/A';
        }
      }
    }

    if (!fetchedBasicData || fetchedBasicData.name === undefined || fetchedBasicData.carColors === undefined) {
      const summer1TrackId = PREDEFINED_TRACKS.find(track => track.name === 'Summer 1')?.id;
      if (summer1TrackId) {
        try {
          const userEntryUrl = buildLeaderboardUrl({ trackId: summer1TrackId, skip: 0, amount: 1, onlyVerified: false, userTokenHash: userId });
          const userEntryResponse = await fetch(userEntryUrl);
          if (userEntryResponse.ok) {
            const userEntryData: { userEntry: any | null } = await userEntryResponse.json().then((d) => ({ userEntry: d.userEntry ? normalizeEntry(d.userEntry) : null }));
            if (userEntryData.userEntry) {
              fetchedBasicData = {
                name: userEntryData.userEntry.name || 'Name Unavailable',
                carColors: userEntryData.userEntry.carColors || '',
                isVerifier: 'N/A'
              };
            } else {
              console.warn("User entry not found on Summer 1 leaderboard.");
            }
          } else {
            console.warn(`Failed to fetch user entry from Summer 1: ${userEntryResponse.status}`);
          }
        } catch (e) {
          console.error("Error fetching user entry from Summer 1:", e);
        }
      }
    }

    if (fetchedBasicData) {
      setBasicUserData(fetchedBasicData);
    } else {
      setUserError('Could not fetch user basic data.');
      setBasicUserData({ name: 'Unavailable', carColors: '', isVerifier: 'N/A' });
    }

    setUserLoading(false);
  }, [fetchUser, buildLeaderboardUrl, PREDEFINED_TRACKS]);

  const processInputAndGetUserId = useCallback(async () => {
    setError(null);
    setUserError(null);
    setResolvedUserId(null);
    setBasicUserData(null);
    setLoading(true);

    if (!userInput) {
      const inputTypeLabel = userInputType === 'usertoken' ? 'User Token' : 'Rank';
      setError(`Please enter a value for ${inputTypeLabel}.`);
      setLoading(false);
      return;
    }

    if (userInputType === 'rank' && !trackId) {
      setError('Please select or enter a Track ID to lookup by Rank.');
      setLoading(false);
      return;
    }

    let targetUserId = '';
    let processingError: string | null = null;
    let rankEntryData: any | null = null;

    try {
      if (userInputType === 'usertoken') {
        try {
          targetUserId = await sha256Hex(userInput);
        } catch (e: any) {
          processingError = 'Failed to hash user token.';
          console.error('Hashing error:', e);
        }
      } else if (userInputType === 'rank') {
        const rank = parseInt(userInput, 10);
        if (!isNaN(rank) && rank > 0) {
          try {
            const skip = Math.max(0, rank - 1);
            const rankLookupUrl = buildLeaderboardUrl({ trackId, skip, amount: 1, onlyVerified: false });
            const response = await fetch(rankLookupUrl);

            if (!response.ok) {
              let errorDetail = `Failed to fetch user by rank: ${response.status}`;
              try {
                const errorJson = await response.json();
                if (errorJson && errorJson.message) {
                  errorDetail = `Failed to fetch user by rank: ${errorJson.message}`;
                }
              } catch (parseError) {
                console.warn("Could not parse error response body:", parseError);
              }
              throw new Error(errorDetail);
            }

            const data: any = await response.json().then((d) => ({ ...d, entries: (d.entries ?? []).map(normalizeEntry) }));
            if (data.entries && data.entries.length > 0) {
              targetUserId = data.entries[0].userId;
              rankEntryData = data.entries[0];
            } else {
              processingError = `No user found at rank ${rank} on this track.`;
            }
          } catch (err: any) {
            processingError = err.message || 'An error occurred while fetching user by rank.';
          }
        } else {
          processingError = 'Please enter a valid positive number for Rank.';
        }
      }

      if (processingError) {
        setError(processingError);
        setResolvedUserId(null);
      } else if (targetUserId) {
        setResolvedUserId(targetUserId);
        setError(null);
        fetchAndDisplayUserData(targetUserId, userInputType === 'usertoken' ? userInput : null, rankEntryData);
      } else {
        setError('Could not determine User ID.');
        setResolvedUserId(null);
        setBasicUserData(null);
        setUserError(null);
      }
    } catch (err: any) {
      processingError = err.message || 'An unexpected error occurred during processing.';
      setError(processingError);
      setResolvedUserId(null);
      setBasicUserData(null);
      setUserError(null);
    } finally {
      setLoading(false);
    }
  }, [userInput, userInputType, trackId, fetchAndDisplayUserData]);

  // Car colours are decoded from the API's concatenated RRGGBB string into one
  // copy button per colour. Each swatch is a real button (focusable, keyboard
  // activatable) with an accessible name, and copies its own hex on press.
  const displayCarColors = (carColors: string) => {
    if (!carColors) return <span className="text-zinc-400">No Color Data</span>;
    const colors = carColors.match(/.{1,6}/g);
    if (!colors) return <span className="text-zinc-400">Invalid Color Data</span>;

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {colors.map((c, i) => {
          const hex = `#${c.padEnd(6, '0')}`;
          return (
            <CopyButton
              key={i}
              text={hex}
              aria-label={`Copy colour ${hex}`}
              title={hex}
              className="h-4 w-4 border-2 border-white/25"
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>
    );
  };

  const showErrorSuggestion = error && (
    error.includes("User not found") ||
    error.includes("No user found at rank") ||
    error.includes("valid positive number for Rank") ||
    error.includes("Failed to hash user token") ||
    error.includes("Please enter a value for") ||
    (userInputType === 'rank' && error.includes("Please select or enter a Track ID")) ||
    (error.includes("Failed to fetch") && (userInput || trackId))
  );

  const inputPlaceholder = userInputType === 'usertoken' ? 'User Token' : 'Rank (e.g., 1)';

  // This variable indicates if the user data section is currently visible
  const isUserDataSectionVisible = userLoading || basicUserData || userError || resolvedUserId;

  return (
    <>
      <Navigation />
      <PageShell>
        <PageTitle
          title="Utils"
          subtitle="Enter a User Token, or a Rank and Track ID, to find the corresponding User ID and player data."
        />

        <Panel className="overflow-hidden">
          <SectionHeader>User ID Finder</SectionHeader>

          <div className="space-y-4 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Select onValueChange={(value: 'usertoken' | 'rank') => {
                setUserInputType(value);
                setUserInput('');
                setResolvedUserId(null);
                setBasicUserData(null);
                setError(null);
                setUserError(null);
              }} defaultValue={userInputType}>
                <SelectTrigger className="w-full sm:w-[220px]" aria-label="Select Input Type">
                  <SelectValue placeholder="Select Input Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="usertoken">User Token</SelectItem>
                  <SelectItem value="rank">Rank and Track ID</SelectItem>
                </SelectContent>
              </Select>

              <label className="flex-1">
                <span className="sr-only">{userInputType === 'usertoken' ? 'User Token' : 'Rank'}</span>
                <Input
                  type={userInputType === 'rank' ? 'number' : 'text'}
                  placeholder={inputPlaceholder}
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  className="w-full"
                />
              </label>
            </div>

            {userInputType === 'usertoken' && (
              <Alert>
                <Info className="h-4 w-4" aria-hidden />
                <AlertTitle>Note</AlertTitle>
                <AlertDescription>
                  Your User Token is confidential and not saved or shared by this website.
                </AlertDescription>
              </Alert>
            )}

            {userInputType === 'rank' && (
              <div className="space-y-3">
                {isOtherTrack ? (
                  <div className="flex items-center gap-2">
                    <label className="flex-1">
                      <span className="sr-only">Track ID</span>
                      <Input
                        type="text"
                        placeholder="Enter Track ID"
                        value={trackId}
                        onChange={(e) => setTrackId(e.target.value)}
                        className="w-full"
                      />
                    </label>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => {
                        setIsOtherTrack(false);
                        setTrackId('');
                      }}
                      title="Select from predefined tracks"
                    >
                      <List className="h-4 w-4" aria-hidden />
                      <span className="sr-only">Select from predefined tracks</span>
                    </Button>
                  </div>
                ) : (
                  <Select onValueChange={(value) => {
                    if (value === 'other') {
                      setIsOtherTrack(true);
                      setTrackId('');
                    } else {
                      setIsOtherTrack(false);
                      setTrackId(value);
                    }
                  }} value={trackId || ''}>
                    <SelectTrigger className="w-full" aria-label="Select Track">
                      <SelectValue placeholder="Select Track" />
                    </SelectTrigger>
                    <SelectContent>
                      {PREDEFINED_TRACKS.map((track) => (
                        <SelectItem key={track.id} value={track.id}>
                          {track.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                )}

                <Alert>
                  <TriangleAlert className="h-4 w-4" aria-hidden />
                  <AlertTitle>Note</AlertTitle>
                  <AlertDescription>
                    Rank is based on live leaderboard data, which updates frequently. Results may change.
                  </AlertDescription>
                </Alert>
              </div>
            )}

            <Button
              onClick={processInputAndGetUserId}
              disabled={loading || !userInput || (userInputType === 'rank' && !trackId)}
              className="w-full"
            >
              {loading ? (
                <>
                  <Spinner className="h-5 w-5" />
                  Processing…
                </>
              ) : (
                <>
                  <Search className="h-5 w-5" aria-hidden />
                  Get User ID
                </>
              )}
            </Button>

            {isUserDataSectionVisible && (
              <div className="space-y-3 border-t-2 border-white/12 pt-4">
                {resolvedUserId && (
                  <div className="space-y-2">
                    <h2 className="flex items-center gap-2 text-base font-semibold uppercase tracking-wide text-white">
                      <User className="h-4 w-4" aria-hidden /> User Information
                    </h2>
                    <p className="flex flex-wrap items-center gap-2 text-[15px] text-zinc-300">
                      <span>User ID:</span>
                      <span className="font-mono break-all text-base text-zinc-200">{resolvedUserId}</span>
                      <CopyButton
                        text={resolvedUserId}
                        aria-label="Copy User ID"
                        title="Copy User ID"
                        className="inline-flex items-center gap-1 border-2 border-transparent px-1.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-[#bed8f7] hover:bg-white/10"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden /> Copy
                      </CopyButton>
                    </p>
                    {basicUserData && basicUserData.name !== 'Unavailable' && (
                      <p className="text-[15px] text-zinc-300">
                        Name: <span className="font-semibold text-white">{basicUserData.name}</span>
                      </p>
                    )}
                    {basicUserData && basicUserData.carColors && (
                      <div className="flex items-center gap-2 text-[15px] text-zinc-300">
                        <span>Car Colors:</span>
                        {displayCarColors(basicUserData.carColors)}
                      </div>
                    )}
                    {basicUserData && basicUserData.isVerifier !== 'N/A' && (
                      <p className="flex items-center gap-2 text-[15px] text-zinc-300">
                        <span>Is Verifier:</span>
                        {basicUserData.isVerifier ? (
                          <span className="flex items-center gap-1 text-green-400">
                            <CheckCircle className="h-4 w-4" aria-hidden /> Yes
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-zinc-400">
                            <Circle className="h-4 w-4" aria-hidden /> No
                          </span>
                        )}
                      </p>
                    )}
                    {userInputType === 'rank' && (
                      <p className="text-[15px] italic text-zinc-400">
                        Is Verifier status cannot be determined when looking up by Rank. A User Token is required for this information.
                      </p>
                    )}
                    {userError && <ErrorNote>{userError}</ErrorNote>}
                  </div>
                )}

                {userLoading && (
                  <div className="flex items-center justify-center gap-2 text-[15px] text-zinc-300">
                    <Spinner className="h-5 w-5" />
                    Fetching user data…
                  </div>
                )}

                {userError && !resolvedUserId && <ErrorNote>{userError}</ErrorNote>}
              </div>
            )}
          </div>
        </Panel>

        {error && <ErrorNote className="mt-4">{error}</ErrorNote>}

        {showErrorSuggestion && (
          <div className="mt-4 flex items-center justify-center gap-2 border-2 border-white/12 bg-[#1a2450] px-3 py-2 text-center text-[15px] text-[#d9b878]">
            <TriangleAlert className="h-4 w-4" aria-hidden />
            <span>Suggestion: Please double-check your input and ensure the correct Input Type is selected. If using Rank, make sure a Track ID is also provided.</span>
          </div>
        )}

        {!isUserDataSectionVisible && (
          <div className="mt-10 space-y-2 text-center text-[15px] text-zinc-400">
            <p>Game version: {API_VERSION}</p>
            <p>
              Play the game:{' '}
              <a
                href="https://www.kodub.com/apps/polytrack"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#bed8f7] hover:underline"
              >
                Polytrack
              </a>
            </p>
          </div>
        )}
      </PageShell>
    </>
  );
};

export default Utils;
