import { expect, it } from "vitest";
import { createProject, createTextLayer, duplicateSlide } from "../model/document";
import { useEditorStore } from "../model/store";

it("propagates shared text across formats and preserves local style and overrides", () => {
  const initial = useEditorStore.getState();
  try {
    const project = createProject();
    const first = project.slides[0];
    const headline = createTextLayer({ text: "Spring", x: 20, y: 50, width: 300, contentLink: "Headline" });
    first.layers = [headline];
    const second = duplicateSlide(first);
    const copy = { ...headline, id: second.layers[0].id, fontSize: 56, x: 240 };
    second.layers = [copy];
    project.slides.push(second);
    useEditorStore.setState({ project, selectedSlideId: first.id });
    initial.updateLayer(headline.id, { text: "Summer" });
    expect(useEditorStore.getState().project.slides[1].layers[0]).toMatchObject({ text: "Summer", fontSize: 56, x: 240 });
    initial.updateLayer(copy.id, { contentLink: undefined }, second.id);
    initial.updateLayer(headline.id, { text: "Autumn" });
    expect(useEditorStore.getState().project.slides[1].layers[0]).toMatchObject({ text: "Summer" });
  } finally {
    useEditorStore.setState(initial);
  }
});
