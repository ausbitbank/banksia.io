<template>
  <header class="market-head">
    <div class="market-head__text">
      <div class="market-eyebrow">
        <span class="home-live-dot is-live" aria-hidden="true"></span>
        {{ $t('marketPageHeader.eyebrow') }}
      </div>
      <h1 class="market-head__title">{{ $t('marketPageHeader.title') }}</h1>
      <p class="market-intro">{{ $t('marketPageHeader.intro') }}</p>
    </div>
    <div class="market-actions">
      <q-btn no-caps outline color="primary" icon="currency_exchange" :label="$t('marketPageHeader.crossChainSwap')" to="/swap" />
      <q-btn no-caps outline color="primary" icon="show_chart" :label="$t('marketPageHeader.priceCharts')" to="/markets" />
      <q-btn no-caps outline color="primary" icon="attach_money" :label="$t('marketPageHeader.hbdTools')" to="/markets#hbd-tools" />
    </div>
  </header>
</template>

<script>
export default {
  name: 'MarketPageHeader'
}
</script>
