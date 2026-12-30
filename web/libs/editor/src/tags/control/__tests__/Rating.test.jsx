/**
 * Unit tests for Rating tag (tags/control/Rating.jsx)
 */
import { render, screen } from "@testing-library/react";
import { Provider } from "mobx-react";
import "../../visual/View";
import "../../object/RichText";
import "../Labels/Labels";
import { HtxRating } from "../Rating";
import AppStore from "../../../stores/AppStore";

const TEXT_REGION = {
  id: "r1",
  from_name: "l",
  to_name: "t",
  type: "labels",
  value: { start: 0, end: 2, text: "Hi", labels: ["A"] },
};

function createRating(attrs, result = []) {
  const store = AppStore.create(
    {
      config: `<View>
        <Text name="t" value="$text" />
        <Labels name="l" toName="t"><Label value="A" /></Labels>
        <Rating name="r" toName="t" ${attrs} />
      </View>`,
      task: { id: 1, data: JSON.stringify({ text: "Hi there" }) },
      interfaces: ["basic"],
    },
    { events: { hasEvent: mock(() => false), invoke: mock() }, messages: {}, settings: {} },
  );

  store.initializeStore({});
  const annotation = store.annotationStore.addAnnotation({ result: [] });

  store.annotationStore.selectAnnotation(annotation.id);
  annotation.deserializeResults(result);
  annotation.updateObjects();

  const ratings = () => annotation.results.filter((r) => r.type === "rating").map((r) => r.mainValue);

  return { store, annotation, rating: annotation.names.get("r"), ratings };
}

function shownStars({ store, rating }) {
  render(
    <Provider store={store}>
      <HtxRating item={rating} />
    </Provider>,
  );
  return screen.getAllByRole("radio").filter((star) => star.getAttribute("aria-checked") === "true").length;
}

describe("Rating default value", () => {
  it("is shown until a rating is picked", () => {
    expect(shownStars(createRating('defaultValue="3"'))).toBe(3);
  });

  it("is saved when the annotation is submitted untouched", () => {
    const { annotation, ratings } = createRating('defaultValue="3"');

    expect(ratings()).toEqual([]);
    annotation.beforeSend();
    expect(ratings()).toEqual([3]);
  });

  it.each([5, 0])("does not replace a rating set to %d", (value) => {
    const { annotation, rating, ratings } = createRating('defaultValue="3"');

    rating.setRating(value);
    annotation.beforeSend();
    expect(ratings()).toEqual([value]);
  });

  it("is the starting point for the hotkey", () => {
    const { rating } = createRating('defaultValue="3"');

    rating.onHotKey();
    expect(rating.rating).toBe(4);
  });

  it("is saved for every region without a rating when required", () => {
    const { annotation, ratings } = createRating('defaultValue="3" perRegion="true" required="true"', [TEXT_REGION]);

    annotation.beforeSend();
    expect(ratings()).toEqual([3]);
  });

  it("saves nothing when it is not set", () => {
    const { annotation, ratings } = createRating("");

    annotation.beforeSend();
    expect(ratings()).toEqual([]);
  });
});
