import { HomePage, homeMetadata } from '@/site/landing/HomePage';

export const metadata = homeMetadata('en');

export default function Page() {
  return <HomePage lang="en" />;
}
