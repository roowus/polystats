/** Centered spinner shown while a lazily-loaded route chunk loads. */
import { Spinner } from '@/components/ui/spinner';

export function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#212b58]">
      <Spinner className="h-6 w-6" />
    </div>
  );
}
