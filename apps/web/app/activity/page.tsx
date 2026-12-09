import type { Metadata } from "next";

import { ActivityView } from "../../components/activity-view";

export const metadata: Metadata = {
  title: "Activity",
  description:
    "Order and fill history for the KYROX workflow, with status-aware titles and clear off-chain and on-chain states.",
};

export default function ActivityPage() {
  return <ActivityView />;
}
