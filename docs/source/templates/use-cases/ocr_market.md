---
title: Optical Character Recognition for Market Research Surveys
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform optical character recognition (OCR).
---

![Screenshot of labeling interface](/images/templates-misc/market-research.png)

In the realm of market research surveys, Optical Character Recognition (OCR) labeled data is essential for enabling AI models to efficiently extract and analyze textual insights from a vast array of unstructured survey responses. These models aim to automate sentiment analysis, trend identification, and customer feedback interpretation, directly affecting data-driven decision-making processes in business strategies.

However, the hurdles in this domain are significant; labeling large volumes of survey data is often time-intensive, leading to potential inconsistencies in labeling accuracy. Additionally, the necessity for domain expertise adds complexity, as annotators must not only accurately identify relevant text but also understand nuanced sentiment and intent. Label Studio effectively addresses these challenges through its hybrid AI + human-in-the-loop approach. The platform employs AI-assisted pre-labeling to accelerate initial data processing, while custom templates and review workflows streamline the annotation process. Moreover, built-in collaboration tools facilitate seamless communication among annotators and experts, ensuring that final labels meet high standards of accuracy and relevance, ultimately enhancing model performance and scalability.

## Labeling configuration

```html
<View>
  <Image name="image" value="$ocr"/>
  <Labels name="label" toName="image">
    <Label value="Customer Feedback" background="green"/>
    <Label value="Product Feature Mention" background="blue"/>
    <Label value="Competitor Reference" background="orange"/>
    <Label value="Pricing Comment" background="purple"/>
    <Label value="Service Satisfaction" background="red"/>
  </Labels>
  <Rectangle name="bbox" toName="image" strokeWidth="3"/>
  <Polygon name="poly" toName="image" strokeWidth="3"/>
  <TextArea name="transcription" toName="image"
            editable="true"
            perRegion="true"
            required="true"
            maxSubmissions="1"
            rows="5"
            placeholder="Transcribed Feedback Text"
            displayMode="region-list"
            />
</View>
```

This configuration performs text extraction tasks on survey response images using multiple shapes. Use this template to select areas with shapes and transcribe the corresponding survey feedback text from each region.

All market research survey text extraction configurations must be enclosed in <a href="https://labelstud.io/tags/view">View</a> tags.

Use the <a href="https://labelstud.io/tags/image">Image</a> object tag to specify the survey response image to annotate:

```xml
<Image name="image" value="$ocr"/>
```

Use the <a href="https://labelstud.io/tags/labels">Labels</a> tag to define which annotation categories are available for tagging the different regions in the survey images:

```xml
<Labels name="label" toName="image">
  <Label value="Customer Feedback" background="green"/>
  <Label value="Product Feature Mention" background="blue"/>
  <Label value="Competitor Reference" background="orange"/>
  <Label value="Pricing Comment" background="purple"/>
  <Label value="Service Satisfaction" background="red"/>
</Labels>
```

You can modify each <code>Label</code>'s <code>value</code> to assign specific survey-related text category labels like "Customer Feedback" or "Pricing Comment" to segments of the image.

Use the <a href="https://labelstud.io/tags/rectangle">Rectangle</a> tag to add unlabeled rectangular regions for annotation:

```xml
<Rectangle name="bbox" toName="image" strokeWidth="3"/>
```

Using the Rectangle tag (instead of RectangleLabels) allows annotators to first draw regions highlighting text areas, assign labels afterward, and then transcribe the text for each selected region. This workflow fits typical market research survey text transcription and facilitates pre-annotation.

Use the <a href="https://labelstud.io/tags/polygon">Polygon</a> tag to add unlabeled polygonal regions:

```xml
<Polygon name="poly" toName="image" strokeWidth="3"/>
```

The <code>strokeWidth</code> attribute controls the thickness of the polygon outline.

Use the <a href="https://labelstud.io/tags/textarea">TextArea</a> tag to add transcription input fields for each labeled region on the image, whether rectangular or polygonal:

```xml
<TextArea name="transcription" toName="image"
          editable="true"
          perRegion="true"
          required="true"
          maxSubmissions="1"
          rows="5"
          placeholder="Transcribed Feedback Text"
          displayMode="region-list"
          />
```

The <code>editable="true"</code> attribute lets annotators revise the transcribed text after submitting it. The <code>displayMode="region-list"</code> shows text areas linked with each region for easier updates. Setting <code>perRegion="true"</code> means each text box corresponds to a specific annotated area, and <code>required="true"</code> enforces text entry before submission. The <code>placeholder</code> sets example prompt text shown in the textbox before entry.