import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/primitives';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function NotFound() {
  useDocumentTitle('Page not found');
  return (
    <div className="px-5 py-16 max-w-xl mx-auto">
      <EmptyState icon={<Compass size={40} strokeWidth={1.5} />} title="Page not found"
        description="That address doesn't match anything in TourneyHQ. It may have been moved, or the link is mistyped."
        action={<Link to="/"><Button>Back to dashboard</Button></Link>} />
    </div>
  );
}
