---
title: Optical Character Recognition for Document Digitization
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform optical character recognition (OCR).
---

![Screenshot of labeling interface](/images/templates-misc/doc-digitize.png)

Accurate Optical Character Recognition (OCR) labeled data is crucial for AI-driven document digitization, as it allows models to effectively convert a wide range of document formats into machine-readable text. High-quality labels empower AI to perform tasks such as text extraction, data classification, and information retrieval, enhancing efficiency across sectors from legal to healthcare.

The document digitization process faces significant challenges, including time-intensive manual labeling, inconsistent quality due to varying annotator skills, and the requirement for domain expertise to understand intricate terminologies. Label Studio tackles these issues head-on by leveraging its hybrid AI-assisted pre-labeling approach, which accelerates the labeling process and reduces the workload for annotators. Our platform enables seamless collaboration through intuitive annotation tools and robust workflow management, while our customizable templates cater specifically to your document types, ensuring that expert validation is integrated at every step. This results in measurable benefits, such as improved model performance, reduced labeling time, heightened expert efficiency, and scalable workflows that adapt to your evolving needs.

## Labeling configuration

```html
<View>
  <Image name="image" value="$ocr"/>
  <Labels name="label" toName="image">
    <Label value="Printed Text" background="green"/>
    <Label value="Handwritten Notes" background="blue"/>
    <Label value="Stamp or Seal" background="orange"/>
    <Label value="Signature" background="purple"/>
  </Labels>
  <Rectangle name="bbox" toName="image" strokeWidth="3"/>
  <Polygon name="poly" toName="image" strokeWidth="3"/>
  <TextArea name="transcription" toName="image"
            editable="true"
            perRegion="true"
            required="true"
            maxSubmissions="1"
            rows="5"
            placeholder="Transcribed Text"
            displayMode="region-list"
            />
</View>
```

This labeling configuration allows you to perform optical character recognition (OCR) tasks on document images using multiple shapes. You can identify regions representing printed text, handwritten notes, stamps or seals, and signatures, then transcribe the text contained within each selected region.

```xml
<Image name="image" value="$ocr"/>
```

Use the `<Image>` tag to specify the document image that requires text region annotation and transcription.

```xml
<Labels name="label" toName="image">
  <Label value="Printed Text" background="green"/>
  <Label value="Handwritten Notes" background="blue"/>
  <Label value="Stamp or Seal" background="orange"/>
  <Label value="Signature" background="purple"/>
</Labels>
```

The `<Labels>` tag defines the types of text-related regions you can apply to the shapes created on the document image, such as distinguishing between printed text, handwriting, stamps, and signatures.

```xml
<Rectangle name="bbox" toName="image" strokeWidth="3"/>
```

The `<Rectangle>` tag enables annotators to draw bounding boxes around areas of interest on the document image where text appears.

```xml
<Polygon name="poly" toName="image" strokeWidth="3"/>
```

The `<Polygon>` tag facilitates more precise delineation of text regions by allowing annotators to outline irregularly shaped areas on the document image.

```xml
<TextArea name="transcription" toName="image"
          editable="true"
          perRegion="true"
          required="true"
          maxSubmissions="1"
          rows="5"
          placeholder="Transcribed Text"
          displayMode="region-list"
/>
```

The `<TextArea>` tag provides editable fields where annotators input the recognized or transcribed text for each labeled region. Setting `editable="true"` permits corrections after submission, `perRegion="true"` links the transcription to specific regions, and `required="true"` ensures no transcription is left blank before task submission.
