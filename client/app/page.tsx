import HomeClient from "@/components/homepage/HomeClient";
import { getHomepageSettings } from "@/lib/homepage-settings";
import { getHomeAdVideos } from "@/lib/ad-videos-server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [settings, adVideos] = await Promise.all([
    Promise.resolve(getHomepageSettings()),
    getHomeAdVideos({ activeOnly: true }),
  ]);

  return (
    <HomeClient
      initialShowHeroVideo={settings.showHeroVideo}
      initialAdVideos={adVideos}
    />
  );
}
