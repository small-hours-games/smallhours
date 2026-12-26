// The words the game can ask for. Each is a category of the Quick, Draw! dataset
// (https://quickdraw.withgoogle.com/data, CC BY 4.0), which the recogniser was
// trained on. The order is the order of the model's outputs: after changing this
// list, train again with scripts/doodle-train.py.
export const WORDS = [
  'airplane', 'apple', 'axe', 'banana', 'baseball bat', 'bed', 'bee', 'bicycle',
  'book', 'bowtie', 'bridge', 'broom', 'bucket', 'bus', 'butterfly', 'cactus',
  'cake', 'camera', 'candle', 'car', 'carrot', 'cat', 'chair', 'clock',
  'cloud', 'crab', 'crown', 'cup', 'diamond', 'donut', 'door', 'drums',
  'ear', 'elephant', 'envelope', 'eye', 'eyeglasses', 'fish', 'flashlight', 'flower',
  'fork', 'giraffe', 'grapes', 'guitar', 'hamburger', 'hammer', 'hand', 'hat',
  'headphones', 'helicopter', 'hot air balloon', 'hourglass', 'house', 'ice cream', 'key', 'knife',
  'ladder', 'laptop', 'leaf', 'light bulb', 'lighthouse', 'lightning', 'lollipop', 'moon',
  'mountain', 'mushroom', 'octopus', 'palm tree', 'pants', 'paper clip', 'parachute', 'pencil',
  'penguin', 'pig', 'pineapple', 'pizza', 'rainbow', 'sailboat', 'saw', 'scissors',
  'shark', 'skateboard', 'skull', 'snail', 'snake', 'snowflake', 'snowman', 'sock',
  'spider', 'stairs', 'star', 'strawberry', 'sun', 'sword', 't-shirt', 'table',
  'television', 'tent', 'tooth', 'tornado', 'traffic light', 'tree', 'triangle', 'umbrella',
  'whale', 'wheel', 'windmill', 'wine glass',
];
