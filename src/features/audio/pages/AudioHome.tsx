import MediaLibrary from "@/components/MediaLibrary";
import { useI18n } from "@/lib/i18n";
import { useAudioStore } from "../stores/audioStore";

export default function AudioHome() {
  const { t } = useI18n();
  const { state } = useAudioStore();
  return (
    <MediaLibrary kinds={["music"]}>
      <a class="text-sm text-muted-foreground underline" href={`/audio/${state.id}`}>{t("library.legacy")}</a>
    </MediaLibrary>
  );
}
