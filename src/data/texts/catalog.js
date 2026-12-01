import originals from "./index.json";
import { validateCatalog } from "../../core/texts";
// Drop original/licensed collections into collections/*.json; IDs must be unique and stable.
const collections = import.meta.glob("./collections/*.json", {
  eager: true,
  import: "default",
});
export default validateCatalog([
  ...originals,
  ...Object.values(collections).flat(),
]);
