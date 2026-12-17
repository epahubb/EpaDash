import { ToastRegion } from "@epadash/ui";
import { useNotificationStore } from "../stores";

export function NotificationContainer() {
  const { notifications, removeNotification } = useNotificationStore();
  return (
    <ToastRegion
      notifications={notifications}
      onDismiss={removeNotification}
    />
  );
}
