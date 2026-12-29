import MediaLibrary from "@/components/MediaLibrary";
import { useI18n } from "@/lib/i18n";
import { useVideoStore } from "../stores/videoStore";

export default function VideoHome() {
  const { t } = useI18n();
  const { state } = useVideoStore();
  return (
    <MediaLibrary kinds={["film","series"]}>
      <a class="text-sm text-muted-foreground underline" href={`/video/${state.id}`}>{t("library.legacy")}</a>
    </MediaLibrary>
  );
}
