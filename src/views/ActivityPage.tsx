import { ActivityFeed } from '../components/ActivityFeed/ActivityFeed';
import { useAppContext } from '../components/Layout/AppContext';

export function ActivityPage() {
  // Start again, with no stored Change IDs, when the sidebar selects another Product
  const { slug } = useAppContext();
  return <ActivityFeed key={slug} />;
}
