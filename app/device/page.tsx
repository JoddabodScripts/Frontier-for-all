import { redirect } from "next/navigation";

/** /device is a convenience address. The real page is one level down. */
export default function DeviceIndex() {
  redirect("/device/verify");
}
