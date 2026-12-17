// Every namespace, registered once. Add a namespace: create ns/<name>.ts with
// defineNs({ en, "pt-BR" }) and list it here.
import account from "./ns/account";
import add from "./ns/add";
import admin from "./ns/admin";
import auth from "./ns/auth";
import budget from "./ns/budget";
import charts from "./ns/charts";
import common from "./ns/common";
import dashboard from "./ns/dashboard";
import errors from "./ns/errors";
import feedback from "./ns/feedback";
import home from "./ns/home";
import importer from "./ns/importer";
import income from "./ns/income";
import nav from "./ns/nav";
import onboarding from "./ns/onboarding";
import people from "./ns/people";
import plan from "./ns/plan";
import planCards from "./ns/planCards";
import review from "./ns/review";
import settings from "./ns/settings";
import transactions from "./ns/transactions";
import tour from "./ns/tour";
import transfers from "./ns/transfers";

export const namespaces = {
  account,
  add,
  admin,
  auth,
  budget,
  charts,
  common,
  dashboard,
  errors,
  feedback,
  home,
  importer,
  income,
  nav,
  onboarding,
  people,
  plan,
  planCards,
  review,
  settings,
  tour,
  transactions,
  transfers,
};
