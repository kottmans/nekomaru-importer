import type { App } from "vue";
import { library } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faCog, faChevronDown, faChevronUp, faChevronLeft } from "@fortawesome/free-solid-svg-icons";
import { createPinia } from "pinia";
import { describeError } from "~/logging";

/**
 * Vue writes an error no component handled to the console as the object itself. Write only
 * its safe description (see ~/logging), in case such an error carries credentials.
 */
export function logUnhandledError(err: unknown) {
  console.error(`Unhandled error: ${describeError(err)}`);
}

export function setupPinia(app: App) {
  const pinia = createPinia();
  app.use(pinia);
}

export function setupApp(app: App) {
  app.config.errorHandler = logUnhandledError;
  setupPinia(app);

  library.add(faCog);
  library.add(faChevronDown);
  library.add(faChevronUp);
  library.add(faChevronLeft);
  app.component("font-awesome-icon", FontAwesomeIcon);
}
