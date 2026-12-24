// Yards and vegetable gardens of Plakhtiivka.
import * as THREE from 'three';
import { createGardens } from './garden-render.js';
import { createYardProps } from './yard-props.js';

export function createYards(data, height) {
  const group = new THREE.Group();
  group.add(createGardens(data, height));
  group.add(createYardProps(data, height));
  return group;
}
