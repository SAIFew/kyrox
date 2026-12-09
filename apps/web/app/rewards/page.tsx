import type { Metadata } from "next";

import { RewardsView } from "../../components/rewards-view";

export const metadata: Metadata = {
  title: "Quests & rewards",
  description:
    "KYROX quests, points, referral links, and the Trading League leaderboard. Points have no cash value and never convert to tokens.",
};

export default function RewardsPage() {
  return (
    <div className="page-width page-stack">
      <header className="page-head">
        <div>
          <h1>Rewards</h1>
          <p className="page-lead">
            Quests recognise recorded activity. Points have no cash value, are not a token, and
            never imply an airdrop.
          </p>
        </div>
      </header>
      <RewardsView />
    </div>
  );
}
