---
title: Object Detection with Bounding Boxes for Autonomous Vehicles
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform object detection with rectangular bounding boxes for autonomous vehicles.
---

![Screenshot of labeling interface](/images/templates-misc/autonomous-vehicles.png)

In the realm of autonomous vehicles, Object Detection with Bounding Boxes labeled data is critical for enabling AI models to accurately identify and categorize objects in real-time, such as pedestrians, cyclists, and traffic signs, ensuring safe navigation and decision-making. The precision of these labels directly influences the performance of the AI model, as any inaccuracies can lead to unsafe or suboptimal driving behaviors.

The challenges of labeling data in this domain are significant; the process is often time-intensive, prone to inconsistency, and requires specialized domain expertise to mitigate errors in classification. Label Studio tackles these challenges by integrating AI-assisted pre-labeling, which accelerates the initial annotation process and reduces the manual effort required. Once pre-labeled, expert validators can review and refine these annotations using our intuitive collaboration tools, ensuring high-quality, consistent labels. Additionally, our customizable templates allow teams to tailor the labeling interface to their specific requirements, increasing their workflow efficiency and scalability. With these features, organizations can significantly reduce labeling timelines, enhance expert productivity, and ultimately improve the overall reliability of their AI models, leading to safer autonomous driving solutions.

## Labeling configuration

```html
<View>
  <Image name="image" value="$image"/>
  <RectangleLabels name="label" toName="image">
    <Label value="Pedestrian" background="orange"/>
    <Label value="Traffic Light" background="red"/>
    <Label value="Autonomous Car" background="blue"/>
    <Label value="Cyclist" background="green"/>
    <Label value="Road Sign" background="yellow"/>
  </RectangleLabels>
</View>
```

This labeling configuration wraps all necessary elements inside <a href="https://labelstud.io/tags/view">View</a> tags.

Use the <a href="https://labelstud.io/tags/image">Image</a> object tag here to specify the sensor data frame or image to annotate.

The <a href="https://labelstud.io/tags/rectanglelabels">RectangleLabels</a> tag allows you to add rectangular bounding boxes tied to your image frame and assign meaningful labels for autonomous vehicle perception tasks, such as pedestrians, traffic lights, vehicles, and other relevant objects. The <a href="https://labelstud.io/tags/label">Label</a> tag specifies the label name and the color used for bounding box visualization.

```json
{
  "x": 50,  # top left corner of the bounding box from 0 to 100% of the image width
  "y": 60,  # top left corner of the bounding box from 0 to 100% of the image height
  "width": 10,  # width of the bounding box from 0 to 100% of the image width
  "height": 20,  # height of the bounding box from 0 to 100% of the image height
  "rotation": 45  # rotation angle in degrees around the top left corner of the bounding box
}
```

When manually adjusting the bounding boxes for objects detected by autonomous vehicle perception systems, rotation angles are saved with reference to the top-left corner of the box in the resulting annotation data. Coordinates x and y represent the top-left corner, width and height are percentages relative to the image dimensions, and rotation specifies the angular orientation in degrees, which helps define the object's pose on the frame.

```html
<View visibleWhen="region-selected">
  <Header value="Describe detected object" />
  <TextArea name="answer" toName="image" editable="true"
            perRegion="true" required="true" placeholder="Add notes about object behavior or conditions..." />
  <Choices name="choices" toName="image"
           perRegion="true">
    <Choice value="Operational"/>
    <Choice value="Faulty"/>
    <Choice value="Occluded"/>
    <Choice value="Unknown"/>
  </Choices>
</View>
```

To enhance perception annotations, you can add a conditional element that prompts annotators to provide additional context or descriptions for detected objects when a bounding box is selected. The <code>visibleWhen</code> property ensures the description fields appear only after selection.

The <a href="https://labelstud.io/tags/header">Header</a> provides instructions, while the <a href="https://labelstud.io/tags/textarea">TextArea</a> enables annotators to add freeform notes related to detected objects, such as environmental conditions or unusual behaviors.

The <a href="https://labelstud.io/tags/choices">Choices</a> control lets annotators specify the operational status of the detected object, like whether it is functioning normally, occluded, or faulty, which is crucial for autonomous system training and validation.
