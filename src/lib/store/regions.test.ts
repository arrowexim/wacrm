import { describe, expect, it } from 'vitest'
import { methodsFor } from './regions'

const all = ['paypal', 'stripe', 'razorpay', 'cashfree', 'mollie', 'paystack', 'cod']

describe('ways to pay by country', () => {
  it('shows regional gateways only in their region', () => {
    expect(methodsFor(all, 'IN', {})).toEqual(['paypal', 'stripe', 'razorpay', 'cashfree', 'cod'])
    expect(methodsFor(all, 'de', {})).toEqual(['paypal', 'stripe', 'mollie', 'cod'])
    expect(methodsFor(all, 'NG', {})).toEqual(['paypal', 'stripe', 'paystack', 'cod'])
    expect(methodsFor(all, 'US', {})).toEqual(['paypal', 'stripe', 'cod'])
  })
  it('a store can show a regional gateway everywhere', () => {
    expect(methodsFor(all, 'US', { razorpay: 'all' })).toContain('razorpay')
  })
  it('shows everything before the country is known, and never leaves a buyer with nothing', () => {
    expect(methodsFor(all, null, {})).toEqual(all)
    expect(methodsFor(['razorpay'], 'US', {})).toEqual(['razorpay'])
  })
})
