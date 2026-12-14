import { EntryWizard } from '@/components/EntryWizard';

export default async function EntryPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ photo?: string | string[] }>;
}) {
  const [{ id }, { photo }] = await Promise.all([params, searchParams]);
  return <EntryWizard key={id} id={id} initialPhotoId={typeof photo === 'string' ? photo : undefined} />;
}
